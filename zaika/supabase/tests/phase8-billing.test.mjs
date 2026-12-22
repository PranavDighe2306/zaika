// Run: npm i @electric-sql/pglite && node phase8-billing.test.mjs ../..   (from supabase/tests)
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2] ?? '../..';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create table realtime.sent(payload jsonb, event text, topic text, private boolean);
 create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ insert into realtime.sent values (payload,event,topic,private) $$;
 grant usage on schema auth, realtime to public; grant all on realtime.sent to public; grant usage on schema public to anon, authenticated, service_role;`);
for (const f of ['001_schema','002_security','003_customer_rpc','005_staff_rpc','006_order_status_broadcast','008_staff_guards','009_kitchen','010_billing'])
  await db.exec(fs.readFileSync(`${root}/supabase/migrations/${f}.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${root}/supabase/seed/001_sample_restaurant.sql`, 'utf8'));

const A = '00000000-0000-0000-0000-0000000000a1';
const user = async () => (await db.query(`insert into auth.users default values returning id`)).rows[0].id;
const [waiter, manager, kitchen] = [await user(), await user(), await user()];
await db.exec(`insert into public.profiles(id) select id from auth.users on conflict do nothing;
  insert into public.staff(user_id,restaurant_id,role) values ('${waiter}','${A}','waiter'),('${manager}','${A}','manager'),('${kitchen}','${A}','kitchen')`);

let pass = 0, fail = 0;
const check = (label, ok) => { console.log(ok ? 'ok  ' : 'FAIL', label); ok ? pass++ : fail++; };
const as = async (role, uid, sql, params) => { await db.exec(`select set_config('request.jwt.sub','${uid ?? ''}',false); set role ${role}`); try { return await db.query(sql, params); } finally { await db.exec('reset role'); } };
const call = async (role, uid, sql, params) => { try { const r = await as(role, uid, sql, params); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, msg: e.message }; } };
const one = async (sql, params) => (await db.query(sql, params)).rows[0];

const tableId = async (n) => (await one(`select id from public.restaurant_tables where number=$1`, [n])).id;
const tokenOf = async (n) => (await one(`select qr_token from public.restaurant_tables where number=$1`, [n])).qr_token;
const dish = async (n) => (await one(`select id from public.menu_items where name=$1`, [n])).id;
const order = async (tok, lines) => (await one(`select public.place_order($1,$2::jsonb) o`, [tok, JSON.stringify(lines)])).o.id;
const bill = async (id) => one(`select * from public.bills where id=$1`, [id]);

// ── table 6: two orders, then a bill
const T6 = await tableId(6), tok6 = await tokenOf(6);
const paneer = await dish('Paneer Makhani'), naan = await dish('Garlic Naan');
const o1 = await order(tok6, [{ menu_item_id: paneer, quantity: 1 }, { menu_item_id: naan, quantity: 2 }]);
const o2 = await order(tok6, [{ menu_item_id: paneer, quantity: 1 }]);
const sub = Number((await one(`select sum(subtotal) s from public.orders where table_id=$1`, [T6])).s);

check('guest (anon) cannot generate a bill', !(await call('anon', null, `select public.generate_bill($1)`, [T6])).ok);
check('kitchen cannot generate a bill', !(await call('authenticated', kitchen, `select public.generate_bill($1)`, [T6])).ok);
const preview = (await one(`select public.get_session_bill($1) b`, [tok6])).b;
check('before billing the guest sees a running tab', preview.state === 'none' && Number(preview.preview.subtotal) === sub && preview.lines.length === 2);
const b1 = (await call('authenticated', waiter, `select public.generate_bill($1) id`, [T6])).rows?.[0]?.id;
check('waiter generates a bill', Boolean(b1));
let b = await bill(b1);
const exp = (s, d = 0) => { const t = s - d, c = Math.round(t * 2.5) / 100; return { c, total: Math.round((t + 2 * c) * 100) / 100 }; };
check('totals = subtotal + 2.5% CGST + 2.5% SGST', Number(b.subtotal) === sub && Number(b.total_amount) === exp(sub).total && Number(b.cgst) === exp(sub).c && Number(b.cgst) === Number(b.sgst));
check('both orders are linked to the bill', (await one(`select count(*)::int n from public.orders where bill_id=$1`, [b1])).n === 2);
check('waiter cannot give a discount', !(await call('authenticated', waiter, `select public.generate_bill($1, 50)`, [T6])).ok);
await call('authenticated', manager, `select public.generate_bill($1, 50)`, [T6]);
b = await bill(b1);
check('manager discount re-computes tax on the discounted amount', Number(b.discount) === 50 && Number(b.total_amount) === exp(sub, 50).total);
check('refreshing keeps the discount (null = keep)', (await call('authenticated', waiter, `select public.generate_bill($1)`, [T6])).ok && Number((await bill(b1)).discount) === 50);
check('discount larger than subtotal rejected', !(await call('authenticated', manager, `select public.generate_bill($1, 999999)`, [T6])).ok);
check('guest sees the open bill with merged lines', await (async () => { const g = (await one(`select public.get_session_bill($1) b`, [tok6])).b; return g.state === 'open' && g.lines.find((l) => l.name === 'Paneer Makhani').quantity === 2; })());
check('wrong token gets nothing', (await one(`select public.get_session_bill('nope') b`)).b === null);

// late order is picked up on refresh, same bill
await order(tok6, [{ menu_item_id: naan, quantity: 1 }]);
await call('authenticated', waiter, `select public.generate_bill($1)`, [T6]);
check('late order added to the same open bill', (await one(`select count(*)::int n from public.bills where table_id=$1 and status='open'`, [T6])).n === 1 && (await one(`select count(*)::int n from public.orders where bill_id=$1`, [b1])).n === 3);
const total6 = Number((await bill(b1)).total_amount);

check('browsers cannot write bills directly', !(await call('authenticated', manager, `update public.bills set status='paid', paid_at=now() where id=$1`, [b1])).ok);
check('browsers cannot insert payments', !(await call('authenticated', manager, `insert into public.payments(restaurant_id,bill_id,method,amount,status,verified_at) values ('${A}','${b1}','cash',1,'succeeded',now())`)).ok);

// ── online payment (backend only)
check('staff cannot call the finalize function', !(await call('authenticated', manager, `select public.finalize_online_payment('order_x','pay_x',1,'upi')`)).ok);
check('guest cannot call the finalize function', !(await call('anon', null, `select public.finalize_online_payment('order_x','pay_x',1,'upi')`)).ok);
const pb = (await call('service_role', null, `select public.get_payable_bill($1) b`, [tok6])).rows[0].b;
check('backend gets the payable amount from the database', Number(pb.total_amount) === total6 && pb.pending_provider_order_id === null);
await call('service_role', null, `select public.record_pending_payment($1,'upi','razorpay','order_T1')`, [b1]);
check('pending payment is reused for the same amount', (await call('service_role', null, `select public.get_payable_bill($1) b`, [tok6])).rows[0].b.pending_provider_order_id === 'order_T1');
check('bill cannot be changed while a payment is pending', !(await call('authenticated', waiter, `select public.generate_bill($1)`, [T6])).ok);
check('cash cannot be taken while a payment is pending', !(await call('authenticated', waiter, `select public.record_cash_payment($1)`, [b1])).ok);
check('guest sees payment_pending', (await one(`select public.get_session_bill($1) b`, [tok6])).b.payment_pending === true);
check('wrong amount rejected', !(await call('service_role', null, `select public.finalize_online_payment('order_T1','pay_T1',1.00,'upi')`)).ok);
check('unknown order rejected', !(await call('service_role', null, `select public.finalize_online_payment('order_nope','pay_T1',$1,'upi')`, [total6])).ok);
check('bill still open after failed attempts', (await bill(b1)).status === 'open');
for (const s of ['accepted', 'preparing', 'ready', 'served']) await db.exec(`update public.orders set status='${s}' where bill_id='${b1}'`);
await call('anon', null, `select public.create_waiter_request($1,'bill')`, [tok6]);
const done = await call('service_role', null, `select public.finalize_online_payment('order_T1','pay_T1',$1,'upi') r`, [total6]);
check('verified payment settles the bill', done.ok && (await bill(b1)).status === 'paid' && (await bill(b1)).paid_at !== null);
check('payment row is succeeded + verified', await (async () => { const p = await one(`select * from public.payments where bill_id=$1`, [b1]); return p.status === 'succeeded' && p.verified_at && p.provider_payment_id === 'pay_T1' && p.method === 'upi'; })());
check('served orders completed', (await one(`select count(*)::int n from public.orders where bill_id=$1 and status='completed'`, [b1])).n === 3);
check('table goes to cleaning and session ends', await (async () => { const t = await one(`select status, session_started_at from public.restaurant_tables where id=$1`, [T6]); return t.status === 'cleaning' && t.session_started_at === null; })());
check('bill request auto-resolved', (await one(`select status from public.waiter_requests where table_id=$1 and type='bill'`, [T6])).status === 'resolved');
check('same confirmation twice is idempotent', (await call('service_role', null, `select public.finalize_online_payment('order_T1','pay_T1',$1,'upi') r`, [total6])).rows?.[0]?.r?.already === true);
check('different transaction for a paid bill rejected', !(await call('service_role', null, `select public.finalize_online_payment('order_T1','pay_OTHER',$1,'upi')`, [total6])).ok);
check('guest sees the paid receipt', (await one(`select public.get_session_bill($1) b`, [tok6])).b.state === 'paid');
check('guest was told the bill changed', (await one(`select count(*)::int n from realtime.sent where event='bill_changed'`)).n >= 3);
check('paid bill is immutable', !(await call('authenticated', manager, `select public.void_bill($1)`, [b1])).ok && !(await call('authenticated', waiter, `select public.generate_bill($1)`, [T6])).ok);
let dbl = true; try { await db.exec(`insert into public.payments(restaurant_id,bill_id,method,amount,status,verified_at) values ('${A}','${b1}','cash',1,'succeeded',now())`); } catch { dbl = false; }
check('a second successful payment on one bill is impossible', dbl === false);
let unv = true; try { await db.exec(`insert into public.payments(restaurant_id,bill_id,method,amount,status) values ('${A}','${b1}','card',1,'succeeded')`); } catch { unv = false; }
check('card payment cannot be "succeeded" without verification', unv === false);

// ── cash, table 7
const T7 = await tableId(7), tok7 = await tokenOf(7);
await order(tok7, [{ menu_item_id: naan, quantity: 2 }]);
const b7 = (await call('authenticated', waiter, `select public.generate_bill($1) id`, [T7])).rows[0].id;
check('kitchen cannot record cash', !(await call('authenticated', kitchen, `select public.record_cash_payment($1)`, [b7])).ok);
const cash = await call('authenticated', waiter, `select public.record_cash_payment($1) id`, [b7]);
check('waiter records cash: bill paid, amount = bill total', cash.ok && (await bill(b7)).status === 'paid' && Number((await one(`select amount from public.payments where bill_id=$1`, [b7])).amount) === Number((await bill(b7)).total_amount));
check('cash payment stamped with who recorded it', (await one(`select recorded_by from public.payments where bill_id=$1`, [b7])).recorded_by === waiter);
check('cash on a paid bill rejected', !(await call('authenticated', waiter, `select public.record_cash_payment($1)`, [b7])).ok);

// ── void, table 8
const T8 = await tableId(8), tok8 = await tokenOf(8);
await order(tok8, [{ menu_item_id: paneer, quantity: 1 }]);
const b8 = (await call('authenticated', waiter, `select public.generate_bill($1) id`, [T8])).rows[0].id;
check('waiter cannot void', !(await call('authenticated', waiter, `select public.void_bill($1)`, [b8])).ok);
check('manager voids; orders become billable again', (await call('authenticated', manager, `select public.void_bill($1)`, [b8])).ok && (await bill(b8)).status === 'void' && (await one(`select count(*)::int n from public.orders where table_id=$1 and bill_id is null`, [T8])).n === 1);
check('a new bill can be generated after a void', (await call('authenticated', waiter, `select public.generate_bill($1) id`, [T8])).ok);

// stale pending payment does not block staff
const b9 = (await one(`select id from public.bills where table_id=$1 and status='open'`, [T8])).id;
await call('service_role', null, `select public.record_pending_payment($1,'card','razorpay','order_OLD')`, [b9]);
await db.exec(`update public.payments set created_at = now() - interval '30 minutes' where provider_order_id='order_OLD'`);
check('abandoned (15+ min) online attempt does not block cash', (await call('authenticated', waiter, `select public.record_cash_payment($1)`, [b9])).ok);
check('abandoned attempt is marked failed', (await one(`select status from public.payments where provider_order_id='order_OLD'`)).status === 'failed');
check('late gateway confirmation for an already-paid bill is refused', !(await call('service_role', null, `select public.finalize_online_payment('order_OLD','pay_OLD',$1,'card')`, [(await bill(b9)).total_amount])).ok);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
