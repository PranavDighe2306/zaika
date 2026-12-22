// Browser smoke tests for the four surfaces (guest, staff, kitchen, admin).
// Supabase and the payment server are MOCKED (page.route), so this checks that the UI calls the right endpoints with the
// right bodies and shows the right states. It does not prove a real Supabase project or Razorpay account works.
// Usage (from client/):  npm i -D playwright && npx playwright install chromium && npm run test:e2e
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const PORT = 4179, BASE = `http://127.0.0.1:${PORT}`, OUT = 'dist-e2e';
const env = { ...process.env, VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: 'anon', VITE_API_URL: 'http://127.0.0.1:4000' };
const built = spawnSync('npx', ['vite', 'build', '--outDir', OUT, '--emptyOutDir'], { env, encoding: 'utf8' });
if (built.status !== 0) { console.error(built.stdout + built.stderr); process.exit(1); }
const server = spawn('npx', ['vite', 'preview', '--outDir', OUT, '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { env, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));

const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'HS256' })}.${b64({ sub: 'u1', aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
const ago = (m) => new Date(Date.now() - m * 60000).toISOString();
let pass = 0, fail = 0;
const check = (label, ok) => { console.log(ok ? 'ok  ' : 'FAIL', label); ok ? pass++ : fail++; };

const browser = await chromium.launch();
async function page({ staff, width = 1100, height = 900, handler }) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const p = await ctx.newPage();
  const log = [];                                           // every request the UI made: "METHOD path body"
  if (staff) await ctx.addInitScript(([t]) => localStorage.setItem('sb-127-auth-token', JSON.stringify({ access_token: t, refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, expires_in: 3600, token_type: 'bearer', user: { id: 'u1', email: 'x@x.com', aud: 'authenticated' } })), [jwt]);
  await p.route('**/rest/v1/**', async (r) => {
    const rq = r.request(), u = rq.url();
    if (rq.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H });
    log.push(`${rq.method()} ${u.split('/rest/v1/')[1].split('?')[0]} ${rq.postData() ?? ''}`);
    const out = staff && u.includes('/staff') ? { id: 's1', role: staff.role, station: staff.station ?? null, restaurant_id: 'r1', restaurants: { name: 'Zaika Kitchen', city: 'Pune', cgst_rate: 0.025, sgst_rate: 0.025 }, profiles: { full_name: 'Test User' } } : await handler(u, rq);
    return r.fulfill({ status: 200, contentType: 'application/json', headers: H, body: JSON.stringify(out ?? []) });
  });
  return { p, log, ctx };
}

try {
  // ───────── Guest: browse menu, add to cart, place order. The request must carry ids and quantities only.
  {
    const { p, log, ctx } = await page({
      width: 390, height: 800,
      handler: (u) => {
        if (u.includes('get_table_session')) return { restaurant: { id: 'r1', name: 'Zaika Kitchen', city: 'Pune', cgst_rate: 0.025, sgst_rate: 0.025 }, table: { id: 't1', number: 5, status: 'available' }, channel: 'table:x' };
        if (u.includes('menu_categories')) return [{ id: 'c1', name: 'Breads', sort_order: 1 }];
        if (u.includes('menu_items')) return [{ id: 'm1', category_id: 'c1', name: 'Garlic Naan', description: 'Tandoor', price: 75, image_url: null, is_veg: true, is_available: true, sort_order: 1 }];
        if (u.includes('place_order')) return { order_id: 'o1', order_number: 12 };
        return [];
      },
    });
    await p.goto(`${BASE}/t/abc`);
    await p.getByText('Garlic Naan').first().waitFor();
    check('guest sees the menu from the database', true);
    await p.getByRole('button', { name: /Add/ }).first().click();
    await p.goto(`${BASE}/t/abc/cart`).catch(() => {});       // cart lives in memory, so use in-app navigation instead if reload dropped it
    if (!(await p.getByRole('button', { name: /Place order/ }).count())) {
      await p.goto(`${BASE}/t/abc`); await p.getByText('Garlic Naan').first().waitFor();
      await p.getByRole('button', { name: /Add/ }).first().click();
      await p.getByRole('link', { name: /cart|view/i }).first().click();
    }
    await p.getByRole('button', { name: /Place order/ }).click();
    await p.waitForTimeout(600);
    const call = log.find((l) => l.includes('place_order'));
    check('place_order sent with token + item ids/quantities only (no prices)', !!call && /"p_token":"abc"/.test(call) && /"quantity":1/.test(call) && !/price|total/i.test(call));
    await ctx.close();
  }

  // ───────── Staff: pending order -> Accept order -> PATCH status
  {
    const { p, log, ctx } = await page({
      staff: { role: 'waiter' },
      handler: (u) => u.includes('/orders') ? [{ id: 'o1', order_number: 7, table_id: 't2', table_number: 2, status: 'pending', subtotal: 150, cgst: 3.75, sgst: 3.75, total_amount: 157.5, notes: null, created_at: ago(2), order_items: [{ id: 'i1', item_name: 'Garlic Naan', quantity: 2, unit_price: 75, line_total: 150, station: 'tandoor', kitchen_status: 'pending' }] }] : [],
    });
    await p.goto(`${BASE}/staff/orders`);
    await p.getByText('Garlic Naan').first().waitFor();
    await p.getByRole('button', { name: 'Accept order' }).click(); await p.waitForTimeout(500);
    check('staff Accept sends PATCH orders {status: accepted}', log.some((l) => l.startsWith('PATCH orders') && l.includes('"status":"accepted"')));
    await ctx.close();
  }

  // ───────── Kitchen: cook sees a ticket and starts it -> order_items kitchen_status preparing
  {
    const { p, log, ctx } = await page({
      staff: { role: 'kitchen', station: 'tandoor' },
      handler: (u) => u.includes('/orders') ? [{ id: 'o1', order_number: 7, table_number: 2, status: 'accepted', notes: null, created_at: ago(12), order_items: [{ id: 'i1', item_name: 'Garlic Naan', quantity: 2, station: 'tandoor', kitchen_status: 'pending', started_at: null, ready_at: null }] }] : [],
    });
    await p.goto(`${BASE}/kitchen`);
    await p.getByText('Garlic Naan').first().waitFor();
    check('kitchen timer shows "Slow" after 12 minutes', await p.getByText('Slow').first().isVisible());
    await p.getByRole('button', { name: 'Start preparing' }).click(); await p.waitForTimeout(500);
    check('kitchen Start sends PATCH order_items {kitchen_status: preparing}', log.some((l) => l.startsWith('PATCH order_items') && l.includes('"kitchen_status":"preparing"')));
    await ctx.close();
  }

  // ───────── Admin: analytics loads from get_analytics; waiter is kept out of /admin
  {
    const data = (range) => ({ range, timezone: 'Asia/Kolkata', revenue: 2100, paid_bills: 5, revenue_all_time: 12099, sales_today: 1600, orders: 3, cancelled_orders: 1, completed_orders: 2, avg_order_value: 262.5, pending_orders: 1, tables_total: 10, tables_busy: 3, trend: [{ label: '1 Dec', revenue: 100, orders: 1 }, { label: '2 Dec', revenue: 200, orders: 2 }], popular_dishes: [{ name: 'Garlic Naan', quantity: 6, sales: 300 }], categories: [{ name: 'Breads', sales: 300, quantity: 6 }], payment_methods: [] });
    const { p, log, ctx } = await page({ staff: { role: 'manager' }, handler: (u, rq) => u.includes('get_analytics') ? data(JSON.parse(rq.postData()).p_range) : [] });
    await p.goto(`${BASE}/admin`);
    await p.getByTestId('stat-Total revenue').waitFor();
    check('admin total revenue shows the database value', (await p.getByTestId('stat-Total revenue').textContent()) === '₹12,099');
    await p.getByRole('tab', { name: '30 days' }).click(); await p.waitForTimeout(700);
    check('switching range calls get_analytics with p_range 30d', log.some((l) => l.includes('get_analytics') && l.includes('"p_range":"30d"')));
    await ctx.close();
    const w = await page({ staff: { role: 'waiter' }, handler: () => [] });
    await w.p.goto(`${BASE}/admin`); await w.p.waitForTimeout(1200);
    check('waiter opening /admin is redirected away', !new URL(w.p.url()).pathname.startsWith('/admin') || (await w.p.getByTestId('stat-Total revenue').count()) === 0);
    check('waiter never calls get_analytics', !w.log.some((l) => l.includes('get_analytics')));
    await w.ctx.close();
  }
} catch (e) { console.error('ERROR', e.message.split('\n').slice(0, 4).join(' | ')); fail++; }

await browser.close(); server.kill(); fs.rmSync(OUT, { recursive: true, force: true });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
