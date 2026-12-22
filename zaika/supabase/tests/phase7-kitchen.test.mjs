// Run: npm i @electric-sql/pglite && node phase7-kitchen.test.mjs ../..   (from supabase/tests)
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2] ?? '../..';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create table realtime.sent(payload jsonb, event text, topic text, private boolean);
 create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.sent values (payload,event,topic,private) $$;
 grant usage on schema auth, realtime to public; grant all on realtime.sent to public; grant usage on schema public to anon, authenticated;`);
for (const f of ['migrations/001_schema.sql','migrations/002_security.sql','migrations/003_customer_rpc.sql','migrations/005_staff_rpc.sql','migrations/006_order_status_broadcast.sql','migrations/008_staff_guards.sql','migrations/009_kitchen.sql','seed/001_sample_restaurant.sql'])
  await db.exec(fs.readFileSync(`${root}/supabase/${f}`, 'utf8'));
const A = '00000000-0000-0000-0000-0000000000a1', B = '00000000-0000-0000-0000-0000000000b2';
await db.exec(`insert into public.restaurants(id,name,slug) values ('${B}','Other','other')`);
const user = async () => (await db.query(`insert into auth.users default values returning id`)).rows[0].id;
const [tandoor, chef, waiter, other] = [await user(), await user(), await user(), await user()];
await db.exec(`insert into public.staff(user_id,restaurant_id,role,station) values
  ('${tandoor}','${A}','kitchen','tandoor'),('${chef}','${A}','kitchen',null),('${waiter}','${A}','waiter',null),('${other}','${B}','kitchen',null)`);

let pass = 0, fail = 0;
const check = (label, ok) => { console.log(ok ? 'ok  ' : 'FAIL', label); ok ? pass++ : fail++; };
const as = async (uid, sql) => { await db.exec(`select set_config('request.jwt.sub','${uid}',false); set role authenticated`); try { return await db.query(sql); } finally { await db.exec('reset role'); } };
const run = async (uid, sql) => { try { return (await as(uid, sql)).affectedRows ?? 0; } catch { return 'denied'; } };

const tok = (await db.query(`select qr_token from public.restaurant_tables where number=4`)).rows[0].qr_token;
const channel = (await db.query(`select public.get_table_session($1)->>'channel' c`, [tok])).rows[0].c;
const id = async (n) => (await db.query(`select id from public.menu_items where name='${n}'`)).rows[0].id;
const place = async () => (await db.query(`select public.place_order($1,$2::jsonb) o`, [tok, JSON.stringify([
  { menu_item_id: await id('Paneer Tikka'), quantity: 2 }, { menu_item_id: await id('Dal Makhani'), quantity: 1 }, { menu_item_id: await id('Sweet Lassi'), quantity: 1 }])])).rows[0].o.id;
const orderStatus = async (oid) => (await db.query(`select status from public.orders where id='${oid}'`)).rows[0].status;
const itemIds = async (oid, st) => (await db.query(`select id from public.order_items where order_id='${oid}' and station='${st}'`)).rows.map((r) => r.id);
const setItem = (uid, ids, s) => run(uid, `update public.order_items set kitchen_status='${s}' where id in (${ids.map((i) => `'${i}'`).join(',')})`);
const broadcasts = async () => (await db.query(`select payload->>'status' s from realtime.sent where event='order_changed' and topic='${channel}' order by payload->>'at'`)).rows.map((r) => r.s);

const o1 = await place();
check('station kitchen sees the order', (await as(tandoor, `select id from public.orders`)).rows.length === 1);
check('station kitchen sees only its own lines', (await as(tandoor, `select station from public.order_items`)).rows.every((r) => r.station === 'tandoor') );
check('all-station kitchen sees all 3 lines', (await as(chef, `select id from public.order_items`)).rows.length === 3);
check('other restaurant kitchen sees nothing', (await as(other, `select id from public.order_items`)).rows.length === 0);
check('kitchen cannot change order status directly', await run(tandoor, `update public.orders set status='accepted' where id='${o1}'`) === 0);

const tIds = await itemIds(o1, 'tandoor'), cIds = await itemIds(o1, 'curry'), dIds = await itemIds(o1, 'drinks');
check('tandoor cannot touch a curry line (RLS)', await setItem(tandoor, cIds, 'preparing') === 0);
check('cannot jump pending -> ready', await setItem(tandoor, tIds, 'ready') === 'denied');
check('tandoor starts its line', await setItem(tandoor, tIds, 'preparing') === 1);
check('order rolled up to preparing', await orderStatus(o1) === 'preparing');
check('started_at stamped by database', (await db.query(`select started_at from public.order_items where id='${tIds[0]}'`)).rows[0].started_at !== null);
check('forged started_at ignored', await run(tandoor, `update public.order_items set started_at='2000-01-01' where id='${tIds[0]}'`) === 1
  && new Date((await db.query(`select started_at from public.order_items where id='${tIds[0]}'`)).rows[0].started_at).getFullYear() > 2000);
check('tandoor marks ready; order not ready yet', await setItem(tandoor, tIds, 'ready') === 1 && await orderStatus(o1) === 'preparing');
check('cannot go back ready -> preparing', await setItem(tandoor, tIds, 'preparing') === 'denied');
check('cannot edit price on a line', await run(chef, `update public.order_items set unit_price=1 where id='${cIds[0]}'`) === 'denied');
await setItem(chef, cIds, 'preparing'); await setItem(chef, cIds, 'ready');
check('still preparing while drinks pending', await orderStatus(o1) === 'preparing');
await setItem(chef, dIds, 'preparing'); await setItem(chef, dIds, 'ready');
check('all lines ready -> order ready', await orderStatus(o1) === 'ready');
check('guest was broadcast preparing then ready', JSON.stringify((await broadcasts()).slice(-2)) === '["preparing","ready"]');

// front-of-house moves order ahead: kitchen lines clear
const o2 = await place();
await run(waiter, `update public.orders set status='preparing' where id='${o2}'`);
await run(waiter, `update public.orders set status='ready' where id='${o2}'`);
check('waiter marking order ready clears kitchen lines', (await db.query(`select count(*)::int n from public.order_items where order_id='${o2}' and kitchen_status<>'ready'`)).rows[0].n === 0);
// cancelled order is closed to the kitchen
const o3 = await place(); await run(waiter, `update public.orders set status='cancelled' where id='${o3}'`);
check('kitchen cannot start a line on a cancelled order', await setItem(chef, await itemIds(o3, 'curry'), 'preparing') === 'denied');

// guest requests
const sentBefore = (await db.query(`select count(*)::int n from realtime.sent where event='request_changed'`)).rows[0].n;
const req = (await db.query(`select public.create_waiter_request($1,'water') r`, [tok])).rows[0].r.id;
check('request insert broadcast to guest channel', (await db.query(`select count(*)::int n from realtime.sent where event='request_changed' and topic='${channel}'`)).rows[0].n === sentBefore + 1);
check('guest sees open request', JSON.stringify((await db.query(`select public.get_open_requests($1) r`, [tok])).rows[0].r) === '[{"type":"water","status":"open"}]');
check('wrong token sees none', JSON.stringify((await db.query(`select public.get_open_requests('nope') r`)).rows[0].r) === '[]');
await run(waiter, `update public.waiter_requests set status='acknowledged' where id='${req}'`);
await run(waiter, `update public.waiter_requests set status='resolved' where id='${req}'`);
check('resolve broadcast sent', (await db.query(`select payload->>'status' s from realtime.sent where event='request_changed' order by payload->>'at' desc limit 1`)).rows[0].s === 'resolved');
check('guest sees none after resolve', JSON.stringify((await db.query(`select public.get_open_requests($1) r`, [tok])).rows[0].r) === '[]');
await db.query(`select public.create_waiter_request($1,'bill')`, [tok]);
check('bill request flips table to bill', (await db.query(`select status from public.restaurant_tables where number=4`)).rows[0].status === 'bill');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
