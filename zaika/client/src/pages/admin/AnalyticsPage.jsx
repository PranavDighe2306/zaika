import { useEffect, useState } from 'react';
import { Banknote, CalendarDays, CheckCircle2, Clock, Receipt, ShoppingBag, Armchair } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAnalytics, RANGES } from '../../hooks/useAnalytics.js';
import LiveBadge from '../../components/staff/LiveBadge.jsx';
import { formatRupees } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';
import { supabase } from '../../lib/supabaseClient.js';

const COLORS = ['#CC5500', '#E8A33D', '#5FA777', '#7C8FB0', '#D9534F', '#9A9086'];
const AXIS = { fill: '#9A9086', fontSize: 11 };
const compact = (v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : `₹${v}`);
const METHOD = { cash: 'Cash', upi: 'UPI', card: 'Card' };

function Stat({ icon: Icon, label, value, hint, tone }) {
  return (
    <div className="rounded-2xl border border-coal-600 bg-coal-800 p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-coal-300"><Icon size={14} className={tone} /> {label}</div>
      <p className="mt-2 font-display text-2xl text-cream sm:text-3xl" data-testid={`stat-${label}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-coal-300">{hint}</p>}
    </div>
  );
}

function Panel({ title, note, children, empty }) {
  return (
    <section className="rounded-2xl border border-coal-600 bg-coal-800 p-4">
      <h2 className="font-semibold text-cream">{title}</h2>
      {note && <p className="mb-3 text-xs text-coal-300">{note}</p>}
      {empty ? <p className="py-10 text-center text-sm text-coal-300">{empty}</p> : <div className="mt-3">{children}</div>}
    </section>
  );
}

const tip = {
  contentStyle: { background: '#100E0C', border: '1px solid #3A332D', borderRadius: 12, color: '#FBF6EC', fontSize: 12 },
  cursor: { fill: 'rgba(255,255,255,.04)' },
};

function Ratings() {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    supabase.from('order_ratings').select('rating').gte('created_at', since)
      .then(({ data, error }) => (error ? setFailed(true) : setRows(data)));
  }, []);
  const total = rows?.length ?? 0;
  const average = total ? (rows.reduce((sum, r) => sum + r.rating, 0) / total).toFixed(1) : null;

  return (
    <Panel title="Customer ratings" note="Last 30 days, one per rated order"
      empty={failed ? 'Could not load ratings.' : !rows ? 'Loading ratings…' : !total && 'No ratings yet.'}>
      <p className="font-display text-3xl text-cream">★ {average} <span className="text-base text-coal-300">from {total} ratings</span></p>
      <ul className="mt-2 text-sm text-coal-200">
        {[5, 4, 3, 2, 1].map((n) => <li key={n}>{n} ★ : {rows?.filter((r) => r.rating === n).length}</li>)}
      </ul>
    </Panel>
  );
}

function TodayMoney() {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    supabase.from('payments').select('method, amount').eq('status', 'succeeded').gte('verified_at', midnight.toISOString())
      .then(({ data, error }) => (error ? setFailed(true) : setRows(data)));
  }, []);
  const sum = (test) => formatRupees((rows ?? []).filter(test).reduce((t, r) => t + Number(r.amount), 0));

  return (
    <Panel title="Today’s money" note="Paid since midnight" empty={failed ? 'Could not load payments.' : !rows && 'Loading…'}>
      <p className="font-display text-3xl text-cream">{sum(() => true)} <span className="text-base text-coal-300">from {rows?.length} bills</span></p>
      <p className="mt-2 text-sm text-coal-200">Cash {sum((r) => r.method === 'cash')} · UPI {sum((r) => r.method === 'upi')} · Other {sum((r) => !['cash', 'upi'].includes(r.method))}</p>
    </Panel>
  );
}

function DayReport() {
  const [day, setDay] = useState(() => new Date().toLocaleDateString('en-CA'));
  const [note, setNote] = useState('');

  async function download() {
    const from = new Date(`${day}T00:00:00`);
    const { data, error } = await supabase.from('payments').select('amount, method, verified_at, bills(bill_number, table_number)')
      .eq('status', 'succeeded').gte('verified_at', from.toISOString()).lt('verified_at', new Date(from.getTime() + 864e5).toISOString()).order('verified_at').limit(1000);
    if (error) return setNote('Could not load that day.');
    if (!data.length) return setNote('No payments on that day.');
    const rows = [['Time', 'Bill', 'Table', 'Method', 'Amount'], ...data.map((r) => [new Date(r.verified_at).toLocaleTimeString('en-GB'), r.bills?.bill_number, r.bills?.table_number, r.method, r.amount]),
      ['', '', '', 'Total', data.reduce((t, r) => t + Number(r.amount), 0).toFixed(2)]];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: `sales-${day}.csv` }).click();
    URL.revokeObjectURL(url);
    setNote('Downloaded.');
  }

  return (
    <Panel title="Daily report" note="Opens in Excel or Google Sheets">
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" aria-label="Report date" className="input-dark !w-auto" value={day} onChange={(e) => setDay(e.target.value)} />
        <button type="button" className="btn btn-primary" onClick={download} disabled={!day}>Download</button>
        <span className="text-sm text-coal-300" role="status">{note}</span>
      </div>
    </Panel>
  );
}

export default function AnalyticsPage() {
  const { loading, error, data, range, setRange, live, reload } = useAnalytics();
  const rangeLabel = RANGES.find((r) => r.id === range).label.toLowerCase();
  const hasSales = data && (data.revenue > 0 || data.orders > 0);

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-cream">Analytics</h1>
          <p className="text-sm text-coal-300">Straight from your orders and paid bills{data ? ` · times in ${data.timezone}` : ''}.</p>
        </div>
        <div className="flex items-center gap-3">
          <LiveBadge live={live} />
          <div className="flex rounded-xl border border-coal-600 bg-coal-800 p-1" role="tablist" aria-label="Date range">
            {RANGES.map((r) => (
              <button key={r.id} role="tab" aria-selected={range === r.id} onClick={() => setRange(r.id)}
                className={cn('rounded-lg px-3 py-1.5 text-sm font-semibold transition', range === r.id ? 'bg-ember-500 text-white' : 'text-coal-200 hover:text-cream')}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-status-bill/40 bg-status-bill/10 p-3 text-sm text-cream" role="alert">
          {error}<button className="btn btn-ghost-dark" onClick={reload}>Retry</button>
        </div>
      )}

      {loading && !data && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-coal-800" />)}</div>}

      <TodayMoney />
      <DayReport />
      <Ratings />

      {data && (
        <div className={cn('space-y-5 transition-opacity', loading && 'opacity-60')}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={Banknote} tone="text-ember-400" label="Total revenue" value={formatRupees(data.revenue_all_time)} hint="All paid bills, ever" />
            <Stat icon={CalendarDays} tone="text-ember-400" label="Today's sales" value={formatRupees(data.sales_today)} hint="Paid bills since midnight" />
            <Stat icon={ShoppingBag} tone="text-ember-400" label="Orders" value={data.orders} hint={`Last ${rangeLabel}${data.cancelled_orders ? ` · ${data.cancelled_orders} cancelled` : ''}`} />
            <Stat icon={Receipt} tone="text-ember-400" label="Avg order value" value={formatRupees(data.avg_order_value)} hint={`Last ${rangeLabel}`} />
            <Stat icon={Clock} tone="text-status-ordering" label="Pending orders" value={data.pending_orders} hint="Waiting to be accepted, right now" />
            <Stat icon={CheckCircle2} tone="text-status-available" label="Completed orders" value={data.completed_orders} hint={`Last ${rangeLabel}`} />
            <Stat icon={Armchair} tone="text-status-occupied" label="Table occupancy" value={`${data.tables_busy}/${data.tables_total}`}
              hint={data.tables_total ? `${Math.round((data.tables_busy / data.tables_total) * 100)}% in use right now` : 'No tables yet'} />
            <Stat icon={Banknote} tone="text-status-available" label={`Revenue (${RANGES.find((r) => r.id === range).label})`} value={formatRupees(data.revenue)} hint={`${data.paid_bills} paid ${data.paid_bills === 1 ? 'bill' : 'bills'}`} />
          </div>

          {!hasSales && <p className="rounded-xl border border-coal-600 bg-coal-800 p-4 text-sm text-coal-200">No sales in this period yet. Charts fill in as orders come in and bills are paid.</p>}

          <Panel title="Revenue trend" note={range === 'today' ? 'Paid bills by hour' : 'Paid bills by day'}>
            <div className="h-64" role="img" aria-label="Revenue trend chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trend} margin={{ left: -10, right: 8, top: 6 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#CC5500" stopOpacity={0.5} /><stop offset="100%" stopColor="#CC5500" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="#2A2521" vertical={false} />
                  <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                  <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={compact} width={52} />
                  <Tooltip {...tip} formatter={(v, k) => [k === 'revenue' ? formatRupees(v) : v, k === 'revenue' ? 'Revenue' : 'Orders']} />
                  <Area type="monotone" dataKey="revenue" stroke="#E67424" strokeWidth={2} fill="url(#rev)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Most popular dishes" note="By quantity ordered, cancelled orders excluded" empty={data.popular_dishes.length ? null : 'No dishes ordered in this period.'}>
              <div style={{ height: Math.max(180, data.popular_dishes.length * 38) }} role="img" aria-label="Popular dishes chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.popular_dishes} layout="vertical" margin={{ left: 0, right: 16 }}>
                    <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" tick={{ ...AXIS, fill: '#C9BFB2' }} tickLine={false} axisLine={false} width={120} />
                    <Tooltip {...tip} formatter={(v, _k, p) => [`${v} sold · ${formatRupees(p.payload.sales)}`, 'Quantity']} />
                    <Bar dataKey="quantity" fill="#CC5500" radius={[0, 6, 6, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Sales by category" note="Ordered value before tax, cancelled orders excluded" empty={data.categories.length ? null : 'No sales in this period.'}>
              <div className="flex flex-col items-center gap-4 sm:flex-row">
                <div className="h-48 w-48 shrink-0" role="img" aria-label="Category sales chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.categories} dataKey="sales" nameKey="name" innerRadius={48} outerRadius={80} paddingAngle={2} stroke="none">
                        {data.categories.map((c, i) => <Cell key={c.name} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Tooltip {...tip} formatter={(v, name) => [formatRupees(v), name]} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="w-full space-y-2 text-sm">
                  {data.categories.map((c, i) => (
                    <li key={c.name} className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 text-coal-200"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />{c.name}</span>
                      <span className="font-semibold text-cream">{formatRupees(c.sales)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          </div>

          {data.payment_methods.length > 0 && (
            <Panel title="Payment methods" note="Collected on bills paid in this period">
              <ul className="grid gap-3 sm:grid-cols-3">
                {data.payment_methods.map((m) => (
                  <li key={m.method} className="rounded-xl bg-coal-700 p-3">
                    <p className="text-xs font-semibold uppercase text-coal-300">{METHOD[m.method] ?? m.method}</p>
                    <p className="font-display text-xl text-cream">{formatRupees(m.amount)}</p>
                    <p className="text-xs text-coal-300">{m.count} {m.count === 1 ? 'payment' : 'payments'}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <p className="text-xs text-coal-400">
            Revenue counts paid bills only (after discount, with tax); voided bills and cancelled orders are left out. Category sales are before tax and include tabs not yet paid, so they won't equal revenue.
          </p>
        </div>
      )}
    </div>
  );
}
