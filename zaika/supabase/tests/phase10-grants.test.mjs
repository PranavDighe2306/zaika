// Privilege audit. Run: node phase10-grants.test.mjs ../..   (from supabase/tests)
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
const root = process.argv[2] ?? '../..';
const db = new PGlite();
await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin;
 create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), raw_user_meta_data jsonb);
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.sub', true),'')::uuid $$;
 create schema realtime; create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as $$ select 1 $$;
 grant usage on schema auth, realtime to public; grant usage on schema public to anon, authenticated, service_role;`);
for (const f of ['001_schema','002_security','003_customer_rpc','005_staff_rpc','006_order_status_broadcast','008_staff_guards','009_kitchen','010_billing','011_analytics','012_indexes'])
  await db.exec(fs.readFileSync(`${root}/supabase/migrations/${f}.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${root}/supabase/seed/001_sample_restaurant.sql`, 'utf8'));


let pass = 0, fail = 0;
const check = (label, ok, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', label, ok ? '' : extra); ok ? pass++ : fail++; };

// Every function in public / private and who may EXECUTE it (directly or via PUBLIC).
const fns = (await db.query(`
  select n.nspname sch, p.proname name, p.prosecdef secdef, p.prorettype::regtype::text ret,
         has_function_privilege('anon', p.oid, 'execute') anon,
         has_function_privilege('authenticated', p.oid, 'execute') auth,
         has_function_privilege('service_role', p.oid, 'execute') svc
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public','private') and p.prokind = 'f' order by 1,2`)).rows;
const by = (f) => fns.filter(f).map((x) => `${x.sch}.${x.name}`).sort();
const GUEST = ['get_table_session','place_order','get_session_orders','create_waiter_request','get_open_requests','get_session_bill'].map((n) => 'public.' + n).sort();
const STAFF = ['generate_bill','void_bill','record_cash_payment','get_analytics'].map((n) => 'public.' + n);
const BACKEND = ['get_payable_bill','record_pending_payment','finalize_online_payment','mark_payment_failed'].map((n) => 'public.' + n);

// Trigger functions can't be called directly (they return trigger), so they are not an access path.
const callable = (x) => x.ret !== 'trigger';
const anonCallable = by((x) => x.sch === 'public' && x.anon && callable(x));
check('anon can execute exactly the guest RPCs', JSON.stringify(anonCallable) === JSON.stringify(GUEST), JSON.stringify(anonCallable));
for (const f of STAFF) check(`${f}: authenticated only, not anon`, fns.find((x) => `${x.sch}.${x.name}` === f)?.auth === true && fns.find((x) => `${x.sch}.${x.name}` === f)?.anon === false);
for (const f of BACKEND) { const x = fns.find((y) => `${y.sch}.${y.name}` === f); check(`${f}: service_role only (not anon, not authenticated)`, x && x.svc && !x.anon && !x.auth, JSON.stringify(x)); }
check('no function in schema private is executable by anon', by((x) => x.sch === 'private' && x.anon && callable(x)).length === 0, JSON.stringify(by((x) => x.sch === 'private' && x.anon && callable(x))));
const privAuth = by((x) => x.sch === 'private' && x.auth && callable(x));
console.log('info: private functions executable by authenticated (needed by RLS policies):', privAuth.join(', ') || 'none');
check('security-definer functions all pin search_path', (await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).rows.length === 0,
  JSON.stringify((await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')`)).rows));

// Tables: RLS on everywhere, and what anon may touch directly.
const tabs = (await db.query(`select c.relname, c.relrowsecurity rls,
   has_table_privilege('anon', c.oid, 'select') s, has_table_privilege('anon', c.oid, 'insert,update,delete') w
   from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`)).rows;
check('RLS enabled on every public table', tabs.every((t) => t.rls), JSON.stringify(tabs.filter((t) => !t.rls)));
check('anon cannot write any table directly', tabs.every((t) => !t.w), JSON.stringify(tabs.filter((t) => t.w)));
// Guests need to read only the menu directly (no orders, bills, payments, staff, requests, tables).
const anonRead = tabs.filter((t) => t.s).map((t) => t.relname);
check('anon table reads limited to the public menu + restaurant info', anonRead.every((n) => ['menu_categories', 'menu_items', 'restaurants'].includes(n)), anonRead.join(','));
// Whatever grants say, RLS must still hide private rows from anon: seed one row and try.
await db.exec(`insert into public.restaurants(id,name,slug) values ('00000000-0000-0000-0000-0000000000f1','R','r') on conflict do nothing`);
await db.exec(`insert into public.bills(restaurant_id,table_number,subtotal,total_amount,status) values ('00000000-0000-0000-0000-0000000000f1',1,10,10,'open')`);
await db.exec(`set role anon`);
for (const t of ['bills', 'payments', 'orders', 'order_items', 'staff', 'waiter_requests', 'restaurant_tables']) {
  let n = -1; try { n = (await db.query(`select count(*)::int c from public.${t}`)).rows[0].c; } catch { n = 0; }
  check(`anon sees 0 rows of ${t}`, n === 0, String(n));
}
await db.exec('reset role');
// Storage-free sanity: service-role-only RPCs refuse anon/authenticated at call time.
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`);
  let denied = false; try { await db.query(`select public.finalize_online_payment('o','p',100,'upi')`); } catch (e) { denied = /permission denied/.test(e.message); }
  await db.exec('reset role');
  check(`${role} is refused finalize_online_payment at call time`, denied);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
