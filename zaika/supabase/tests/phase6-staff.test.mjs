// Run: npm i @electric-sql/pglite && node phase6-staff.test.mjs ../..   (from supabase/tests)
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2] ?? '../..';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ select 1 $$;
 grant usage on schema auth, realtime to public; grant usage on schema public to anon, authenticated;`);
for (const f of ['migrations/001_schema.sql','migrations/002_security.sql','migrations/003_customer_rpc.sql','migrations/005_staff_rpc.sql','migrations/006_order_status_broadcast.sql','migrations/008_staff_guards.sql','seed/001_sample_restaurant.sql'])
  await db.exec(fs.readFileSync(`${root}/supabase/${f}`, 'utf8'));
const A = '00000000-0000-0000-0000-0000000000a1', B = '00000000-0000-0000-0000-0000000000b2';
await db.exec(`insert into public.restaurants(id,name,slug) values ('${B}','Other','other')`);
const user = async () => (await db.query(`insert into auth.users default values returning id`)).rows[0].id;
const waiter = await user(), manager = await user(), kitchen = await user(), outsider = await user();
await db.exec(`insert into public.staff(user_id,restaurant_id,role) values
  ('${waiter}','${A}','waiter'),('${manager}','${A}','manager'),('${kitchen}','${A}','kitchen'),('${outsider}','${B}','waiter')`);

let pass = 0, fail = 0;
const check = (label, ok) => { console.log(ok ? 'ok  ' : 'FAIL', label); ok ? pass++ : fail++; };
const as = async (uid, sql) => { await db.exec(`select set_config('request.jwt.sub','${uid}',false); set role authenticated`); try { return await db.query(sql); } finally { await db.exec('reset role'); } };
const allowed = async (uid, sql) => { try { return (await as(uid, sql)).affectedRows ?? 0; } catch { return 'denied'; } };

const tok = (await db.query(`select qr_token from public.restaurant_tables where number=3`)).rows[0].qr_token;
const dish = (await db.query(`select id from public.menu_items where name='Dal Makhani'`)).rows[0].id;
const place = async () => (await db.query(`select public.place_order($1,$2::jsonb) o`, [tok, JSON.stringify([{ menu_item_id: dish, quantity: 1 }])])).rows[0].o.id;
const oid = await place();
const setStatus = (uid, id, s) => allowed(uid, `update public.orders set status='${s}' where id='${id}'`);

check('waiter sees the order', (await as(waiter, `select id from public.orders`)).rows.length === 1);
check('other restaurant staff sees nothing', (await as(outsider, `select id from public.orders`)).rows.length === 0);
check('outsider cannot update it', await setStatus(outsider, oid, 'accepted') === 0);
check('kitchen role cannot update orders (RLS)', await setStatus(kitchen, oid, 'accepted') === 0);
check('cannot skip pending -> served', await setStatus(waiter, oid, 'served') === 'denied');
for (const s of ['accepted', 'preparing', 'ready', 'served', 'completed']) check(`waiter moves order to ${s}`, await setStatus(waiter, oid, s) === 1);
check('cannot reopen a completed order', await setStatus(waiter, oid, 'pending') === 'denied');
check('waiter cannot change amounts', await allowed(waiter, `update public.orders set total_amount=1 where id='${oid}'`) === 'denied');

const o2 = await place(); await setStatus(waiter, o2, 'accepted');
check('waiter can cancel an accepted order', await setStatus(waiter, o2, 'cancelled') === 1);
const o3 = await place(); await setStatus(waiter, o3, 'preparing');
check('waiter cannot cancel a preparing order', await setStatus(waiter, o3, 'cancelled') === 'denied');
check('manager can cancel a preparing order', await setStatus(manager, o3, 'cancelled') === 1);

// waiter requests
const req = (await db.query(`select public.create_waiter_request($1,'water') r`, [tok])).rows[0].r.id;
check('waiter sees the request', (await as(waiter, `select id from public.waiter_requests`)).rows.length === 1);
check('outsider cannot see it', (await as(outsider, `select id from public.waiter_requests`)).rows.length === 0);
check('waiter acknowledges', await allowed(waiter, `update public.waiter_requests set status='acknowledged' where id='${req}'`) === 1);
check('waiter cannot edit request type', await allowed(waiter, `update public.waiter_requests set type='bill' where id='${req}'`) === 'denied');
check('waiter cannot forge resolved_by', await allowed(waiter, `update public.waiter_requests set resolved_by='${manager}' where id='${req}'`) === 1
  && (await db.query(`select resolved_by from public.waiter_requests where id='${req}'`)).rows[0].resolved_by === null);
check('waiter resolves', await allowed(waiter, `update public.waiter_requests set status='resolved' where id='${req}'`) === 1);
const r = (await db.query(`select resolved_by, resolved_at from public.waiter_requests where id='${req}'`)).rows[0];
check('database stamped resolver + time', r.resolved_by === waiter && r.resolved_at !== null);
check('cannot reopen a resolved request', await allowed(waiter, `update public.waiter_requests set status='open' where id='${req}'`) === 'denied');

// floor
check('waiter can change table status', await allowed(waiter, `update public.restaurant_tables set status='cleaning' where number=3`) === 1);
check('waiter cannot renumber a table', await allowed(waiter, `update public.restaurant_tables set number=99 where number=3`) === 'denied');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
