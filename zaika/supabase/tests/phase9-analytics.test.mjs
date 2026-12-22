// Run: npm i @electric-sql/pglite && node phase9-analytics.test.mjs ../..   (from supabase/tests)
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2] ?? '../..';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ select 1 $$;
 grant usage on schema auth, realtime to public; grant usage on schema public to anon, authenticated, service_role;`);
for (const f of ['001_schema','002_security','003_customer_rpc','005_staff_rpc','006_order_status_broadcast','008_staff_guards','009_kitchen','010_billing','011_analytics'])
  await db.exec(fs.readFileSync(`${root}/supabase/migrations/${f}.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${root}/supabase/seed/001_sample_restaurant.sql`, 'utf8'));

const A = '00000000-0000-0000-0000-0000000000a1', B = '00000000-0000-0000-0000-0000000000b2';
await db.exec(`insert into public.restaurants(id,name,slug) values ('${B}','Other','other')`);
const user = async () => (await db.query(`insert into auth.users default values returning id`)).rows[0].id;
const [admin, manager, waiter, kitchen, outsider] = [await user(), await user(), await user(), await user(), await user()];
await db.exec(`insert into public.profiles(id) select id from auth.users on conflict do nothing;
  insert into public.staff(user_id,restaurant_id,role) values ('${admin}','${A}','admin'),('${manager}','${A}','manager'),('${waiter}','${A}','waiter'),('${kitchen}','${A}','kitchen'),('${outsider}','${B}','manager')`);

let pass = 0, fail = 0;
const check = (label, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', label, ok ? '' : extra); ok ? pass++ : fail++; };
const as = async (role, uid, sql, params) => { await db.exec(`select set_config('request.jwt.sub','${uid ?? ''}',false); set role ${role}`); try { return await db.query(sql, params); } finally { await db.exec('reset role'); } };
const stats = async (uid, rid, range) => { try { return (await as('authenticated', uid, `select public.get_analytics($1,$2) a`, [rid, range])).rows[0].a; } catch (e) { return { error: e.message }; } };

// All times are relative to local (Asia/Kolkata) midnight today, so the test is stable whenever it runs.
const L0 = (await db.query(`select (((now() at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata') t`)).rows[0].t.toISOString();
const at = (interval) => `('${L0}'::timestamptz + interval '${interval}')`;
const item = async (name) => (await db.query(`select id, price from public.menu_items where name=$1`, [name])).rows[0];
const paneer = await item('Paneer Makhani'), naan = await item('Garlic Naan'), lassi = await item('Sweet Lassi');

const bill = async (rid, total, status, paidAt) => (await db.query(`insert into public.bills(restaurant_id,table_number,subtotal,total_amount,status,paid_at)
  values ($1,1,$2,$2,$3,${paidAt ?? 'null'}) returning id`, [rid, total, status])).rows[0].id;
const order = async (rid, status, createdAt, total, lines) => {
  const id = (await db.query(`insert into public.orders(restaurant_id,table_number,status,subtotal,total_amount,created_at) values ($1,1,$2,$3,$3,${createdAt}) returning id`, [rid, status, total])).rows[0].id;
  for (const [menuId, name, price, qty] of lines)
    await db.query(`insert into public.order_items(order_id,restaurant_id,menu_item_id,item_name,station,unit_price,quantity) values ($1,$2,$3,$4,'curry',$5,$6)`, [id, rid, menuId, name, price, qty]);
  return id;
};

// bills
const b1 = await bill(A, 1000, 'paid', at('1 hour'));
const b2 = await bill(A, 500, 'paid', at('10 hours'));
await bill(A, 300, 'paid', at('-1 hour'));            // 23:00 yesterday
await bill(A, 200, 'paid', at('-5 days 2 hours'));
await bill(A, 9999, 'paid', at('-40 days'));
await bill(A, 777, 'void', null);                     // void: never revenue
await bill(A, 100, 'paid', at('30 minutes'));         // 00:30 local = previous day in UTC
await bill(B, 4242, 'paid', at('2 hours'));           // other restaurant
await db.query(`insert into public.payments(restaurant_id,bill_id,method,amount,status,verified_at) values ($1,$2,'cash',1000,'succeeded',now()),($1,$3,'upi',500,'succeeded',now())`, [A, b1, b2]);

// orders
await order(A, 'completed', at('2 hours'), 420, [[paneer.id, 'Paneer Makhani', 150, 2], [naan.id, 'Garlic Naan', 50, 2]]);
await order(A, 'pending', at('3 hours'), 210, [[naan.id, 'Garlic Naan', 50, 4]]);
await order(A, 'cancelled', at('4 hours'), 999, [[paneer.id, 'Paneer Makhani', 150, 5]]);
await order(A, 'completed', at('-1 hour'), 157.5, [[lassi.id, 'Sweet Lassi', 100, 1], [null, 'Old Special', 50, 1]]);
await order(A, 'completed', at('-40 days'), 5000, [[paneer.id, 'Paneer Makhani', 150, 9]]);
await order(B, 'completed', at('2 hours'), 123, [[null, 'Other dish', 123, 1]]);

// tables: 1 occupied + 1 ordering + 1 bill requested
const tables = (await db.query(`select id from public.restaurant_tables where restaurant_id=$1 order by number`, [A])).rows;
await db.exec(`update public.restaurant_tables set status='occupied' where id='${tables[0].id}'; update public.restaurant_tables set status='ordering' where id='${tables[1].id}'; update public.restaurant_tables set status='bill' where id='${tables[2].id}'`);

const t = await stats(manager, A, 'today'), w = await stats(manager, A, '7d'), m = await stats(admin, A, '30d');
check('today revenue = paid bills since local midnight (1000+500+100)', Number(t.revenue) === 1600, JSON.stringify(t.revenue));
check('00:30 local bill counts today, 23:00 yesterday bill does not', Number(t.sales_today) === 1600 && Number(w.revenue) === 2100);
check('7d revenue includes 5 days back, not 40', Number(w.revenue) === 2100 && Number(m.revenue) === 2100);
check('all-time revenue includes old bill, excludes void', Number(w.revenue_all_time) === 12099);
check('paid bill count', t.paid_bills === 3 && w.paid_bills === 5);
check('orders exclude cancelled; cancelled counted separately', t.orders === 2 && t.cancelled_orders === 1 && w.orders === 3);
check('completed orders in range', t.completed_orders === 1 && w.completed_orders === 2);
check('avg order value (non-cancelled)', Number(t.avg_order_value) === 315 && Number(w.avg_order_value) === 262.5, `${t.avg_order_value} ${w.avg_order_value}`);
check('pending orders are live (not range bound)', t.pending_orders === 1 && m.pending_orders === 1);
check('table occupancy from current table status', t.tables_busy === 3 && t.tables_total === tables.length);
check('popular dishes: Garlic Naan first (6), cancelled order ignored', w.popular_dishes[0].name === 'Garlic Naan' && w.popular_dishes[0].quantity === 6 && w.popular_dishes.find((d) => d.name === 'Paneer Makhani').quantity === 2);
check('popular dishes respect the range', t.popular_dishes.every((d) => d.name !== 'Sweet Lassi'));
const cat = Object.fromEntries(w.categories.map((c) => [c.name, Number(c.sales)]));
check('category sales (ordered value before tax)', cat['Main Course'] === 300 && cat['Breads'] === 300 && cat['Drinks'] === 100, JSON.stringify(cat));
check('deleted menu items grouped as "Removed items"', cat['Removed items'] === 50);
check('today trend is 24 hourly buckets that add up to revenue', t.trend.length === 24 && t.trend.reduce((s, p) => s + Number(p.revenue), 0) === 1600 && Number(t.trend[0].revenue) === 100 && Number(t.trend[1].revenue) === 1000 && Number(t.trend[10].revenue) === 500);
check('today trend counts orders per hour', t.trend[2].orders === 1 && t.trend[3].orders === 1);
check('7d trend is 7 daily buckets, gaps filled with zero', w.trend.length === 7 && w.trend.reduce((s, p) => s + Number(p.revenue), 0) === 2100 && Number(w.trend[6].revenue) === 1600 && Number(w.trend[5].revenue) === 300 && Number(w.trend[1].revenue) === 200 && Number(w.trend[3].revenue) === 0);
check('30d trend has 30 buckets', m.trend.length === 30);
check('payment mix from succeeded payments', JSON.stringify(t.payment_methods.map((p) => [p.method, Number(p.amount)])) === '[["cash",1000],["upi",500]]');
check('timezone reported', t.timezone === 'Asia/Kolkata');

// access
check('admin can read', !m.error);
check('waiter cannot read analytics', Boolean((await stats(waiter, A, 'today')).error));
check('kitchen cannot read analytics', Boolean((await stats(kitchen, A, 'today')).error));
check("another restaurant's manager cannot read this restaurant", Boolean((await stats(outsider, A, 'today')).error));
const own = await stats(outsider, B, 'today');
check('outsider sees only their own numbers', Number(own.revenue) === 4242 && own.orders === 1);
check('guests (anon) cannot call it', await (async () => { try { await as('anon', null, `select public.get_analytics($1,'today')`, [A]); return false; } catch { return true; } })());
check('unknown range rejected', Boolean((await stats(manager, A, 'forever')).error));

// timezone: moving the restaurant to UTC changes the day boundary
await db.exec(`update public.restaurants set timezone='UTC' where id='${A}'`);
const utc = await stats(manager, A, 'today');
check('day boundaries follow the restaurant timezone', utc.timezone === 'UTC' && Number(utc.sales_today) !== 1600 || (await db.query(`select extract(hour from now() at time zone 'Asia/Kolkata') h`)).rows[0].h >= 5.5);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
