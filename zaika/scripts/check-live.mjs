// Checks a DEPLOYED setup. Usage (Node >= 22):
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... API_URL=https://your-server node scripts/check-live.mjs
// Uses only the PUBLIC anon key. It proves the database is locked down as designed and the server is reachable.
const { SUPABASE_URL: S, SUPABASE_ANON_KEY: K, API_URL: A } = process.env;
if (!S || !K) { console.error('Set SUPABASE_URL and SUPABASE_ANON_KEY (and API_URL for the server check).'); process.exit(2); }
const h = { apikey: K, authorization: `Bearer ${K}`, 'content-type': 'application/json' };
let bad = 0; const ok = (label, good, info = '') => { console.log(good ? 'ok  ' : 'FAIL', label, good ? '' : info); if (!good) bad++; };
const get = async (p) => { const r = await fetch(`${S}/rest/v1/${p}`, { headers: h }); return { s: r.status, j: await r.json().catch(() => null) }; };
const rpc = async (n, b) => { const r = await fetch(`${S}/rest/v1/rpc/${n}`, { method: 'POST', headers: h, body: JSON.stringify(b) }); return { s: r.status, j: await r.json().catch(() => null) }; };

for (const t of ['bills', 'payments', 'orders', 'order_items', 'staff', 'waiter_requests', 'restaurant_tables']) {
  const r = await get(`${t}?select=*&limit=1`);
  ok(`anon reads no rows from ${t}`, r.s === 401 || r.s === 403 || (r.s === 200 && Array.isArray(r.j) && r.j.length === 0), `${r.s} ${JSON.stringify(r.j).slice(0, 80)}`);
}
const menu = await get('menu_items?select=id&limit=1'); ok('menu is readable (guests need it)', menu.s === 200, String(menu.s));
const w = await fetch(`${S}/rest/v1/orders`, { method: 'POST', headers: h, body: JSON.stringify({ status: 'pending' }) }); ok('anon cannot insert orders directly', w.status >= 400, String(w.status));
const an = await rpc('get_analytics', { p_restaurant: '00000000-0000-0000-0000-000000000000', p_range: 'today' }); ok('anon cannot call get_analytics', an.s >= 400, String(an.s));
const fp = await rpc('finalize_online_payment', { p_provider_order_id: 'x', p_provider_payment_id: 'x', p_amount: 1, p_method: 'upi' }); ok('anon cannot call finalize_online_payment', fp.s >= 400, String(fp.s));
const bad_t = await rpc('get_table_session', { p_token: 'not-a-real-token' }); ok('a wrong QR token reveals nothing', bad_t.s < 500 && (!bad_t.j || (Array.isArray(bad_t.j) ? bad_t.j.length === 0 : !bad_t.j.table)), JSON.stringify(bad_t.j).slice(0, 80));
if (A) {
  const c = await fetch(`${A}/api/payments/config`).then((r) => r.json()).catch(() => null);
  ok('server reachable, payments config answers', !!c && 'enabled' in c, JSON.stringify(c));
  console.log('info: payments testMode =', c?.testMode, '(must be true until you deliberately go live)');
}
console.log(bad ? `\n${bad} problem(s)` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
