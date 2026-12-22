import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2];
const db = new PGlite();
const run = async (f) => { await db.exec(fs.readFileSync(`${root}/supabase/${f}`, 'utf8')); console.log('ok', f); };
// Minimal stand-ins for Supabase-provided pieces
await db.exec(`
 create role anon nologin; create role authenticated nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create table realtime.sent(payload jsonb, event text, topic text, private boolean);
 create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.sent values (payload,event,topic,private) $$;
 grant usage on schema realtime to public; grant all on realtime.sent to public; grant execute on function realtime.send to public;
 grant usage on schema auth to public; grant usage on schema public to anon, authenticated;
`);
for (const f of ['migrations/001_schema.sql','migrations/002_security.sql','migrations/003_customer_rpc.sql','migrations/005_staff_rpc.sql','migrations/006_order_status_broadcast.sql','seed/001_sample_restaurant.sql']) await run(f);

const token = (await db.query(`select qr_token from public.restaurant_tables where number=5`)).rows[0].qr_token;
await db.exec(`set role anon`);
const sess = (await db.query(`select public.get_table_session($1) s`, [token])).rows[0].s;
console.log('session', JSON.stringify(sess));
const items = (await db.query(`select id from public.menu_items where name in ('Paneer Makhani','Garlic Naan') order by name`)).rows;
const order = (await db.query(`select public.place_order($1, $2::jsonb, 'less spicy') o`, [token, JSON.stringify([{menu_item_id: items[0].id, quantity:1},{menu_item_id: items[1].id, quantity:2}])])).rows[0].o;
console.log('order', JSON.stringify(order));
const bad = await db.query(`select public.get_session_orders('nope') x`);
console.log('wrong token orders:', JSON.stringify(bad.rows[0].x));
let blocked; try { await db.query(`select * from public.orders`); blocked='READ ALLOWED (BAD)'; } catch(e){ blocked='anon cannot read orders: '+e.message; }
console.log(blocked);
await db.exec(`reset role`);
await db.exec(`update public.orders set status='accepted'`);
await db.exec(`update public.orders set status='preparing'`);
await db.exec(`update public.orders set status='ready'`);
const sent = (await db.query(`select event, topic, private, payload->>'status' status from realtime.sent order by 1`)).rows;
console.log('broadcasts', sent.length, JSON.stringify(sent.map(r=>r.status)), 'topic ok:', sent.every(r=>r.topic===sess.channel), 'private=false:', sent.every(r=>r.private===false), 'token not in topic:', !sent[0].topic.includes(token));
const final = (await db.query(`select public.get_session_orders($1) x`, [token])).rows[0].x;
console.log('session orders', JSON.stringify(final.map(o=>({n:o.order_number,s:o.status,t:o.total_amount,items:o.items.length}))));
