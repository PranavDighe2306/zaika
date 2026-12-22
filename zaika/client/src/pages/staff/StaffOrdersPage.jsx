import { useMemo, useState } from 'react';
import { ClipboardList, Loader2, Search } from 'lucide-react';
import { useStaffOrders } from '../../hooks/useStaffOrders.js';
import { useNow } from '../../hooks/useNow.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ACTIVE, STATUS_LABEL } from '../../lib/orderFlow.js';
import { cn } from '../../lib/cn.js';
import OrderCard from '../../components/staff/OrderCard.jsx';
import LiveBadge from '../../components/staff/LiveBadge.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';

const FILTERS = [['active', 'Active'], ['pending', 'Pending'], ['accepted', 'Accepted'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['served', 'Served'], ['done', 'Completed / cancelled']];

export default function StaffOrdersPage() {
  const { membership } = useAuth();
  const { orders, loading, error, live, reload, setStatus } = useStaffOrders();
  const toast = useToast();
  const now = useNow();
  const [filter, setFilter] = useState('active');
  const [table, setTable] = useState('');
  const [cancelling, setCancelling] = useState(null);

  const counts = useMemo(() => {
    const c = { active: 0, done: 0 };
    orders.forEach((o) => {
      c[o.status] = (c[o.status] ?? 0) + 1;
      if (ACTIVE.includes(o.status)) c.active += 1;
      if (['completed', 'cancelled'].includes(o.status)) c.done += 1;
    });
    return c;
  }, [orders]);

  const visible = useMemo(() => orders.filter((o) => {
    if (table.trim() && String(o.table_number) !== table.trim()) return false;
    if (filter === 'active') return ACTIVE.includes(o.status);
    if (filter === 'done') return ['completed', 'cancelled'].includes(o.status);
    return o.status === filter;
  }).sort((a, b) => (filter === 'done' ? 0 : new Date(a.created_at) - new Date(b.created_at))), [orders, filter, table]);

  const run = async (fn, ok) => { try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(e.message); } };
  const advance = (o, next) => run(() => setStatus(o.id, next), `Table ${o.table_number}: ${STATUS_LABEL[next].toLowerCase()}`);

  if (loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading orders" /></div>;
  if (error && orders.length === 0) {
    return <div className="py-24 text-center text-coal-200"><p>{error}</p><button className="btn btn-ghost-dark mt-4" onClick={reload}>Try again</button></div>;
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Orders</h1>
          <p className="text-sm text-coal-300">Last 24 hours · new orders appear on their own</p>
        </div>
        <LiveBadge live={live} />
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Order status">
          {FILTERS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}
              className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors',
                filter === id ? 'border-ember-500 bg-ember-500 text-white' : 'border-coal-500 bg-coal-700 text-coal-200 hover:bg-coal-600')}>
              {label} <span className="opacity-70">{counts[id] ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="relative sm:w-36">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-coal-300" />
          <input className="input-dark !pl-9" inputMode="numeric" placeholder="Table #" aria-label="Filter by table number" value={table} onChange={(e) => setTable(e.target.value.replace(/\D/g, ''))} />
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="mt-16 text-center text-coal-200">
          <ClipboardList className="mx-auto mb-3 text-coal-400" size={34} />
          <p className="font-display text-xl font-bold text-cream">{filter === 'active' && !table ? 'No active orders' : 'No orders match'}</p>
          <p className="mt-1 text-sm">{filter === 'active' && !table ? 'New orders will show up here the moment guests place them.' : 'Try another status or clear the table filter.'}</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {visible.map((o) => <OrderCard key={o.id} order={o} role={membership.role} now={now} onAdvance={advance} onCancel={setCancelling} />)}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelling)} title="Cancel this order?" confirmLabel="Cancel order"
        message={cancelling && `Order #${cancelling.order_number} for Table ${cancelling.table_number} will be cancelled and the guest will see it. This can't be undone.`}
        onCancel={() => setCancelling(null)}
        onConfirm={() => { const o = cancelling; setCancelling(null); run(() => setStatus(o.id, 'cancelled'), `Order #${o.order_number} cancelled`); }}
      />
    </div>
  );
}
