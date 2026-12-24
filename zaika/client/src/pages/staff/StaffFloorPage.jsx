import { useMemo, useState } from 'react';
import { BellRing, Clock, Loader2, Users } from 'lucide-react';
import { useTables } from '../../hooks/useTables.js';
import { useStaffOrders } from '../../hooks/useStaffOrders.js';
import { useStaffRequests } from '../../hooks/useStaffRequests.js';
import { useNow } from '../../hooks/useNow.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { STATUS_META, STATUS_ORDER } from '../../config/tableStatus.js';
import { ACTIVE, STATUS_LABEL, ago } from '../../lib/orderFlow.js';
import { cn } from '../../lib/cn.js';
import StatusDot from '../../components/ui/StatusDot.jsx';
import LiveBadge from '../../components/staff/LiveBadge.jsx';
import OrderCard from '../../components/staff/OrderCard.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { RequestRow } from './StaffRequestsPage.jsx';

export default function StaffFloorPage() {
  const { membership } = useAuth();
  const toast = useToast();
  const now = useNow();
  const tablesApi = useTables();
  const ordersApi = useStaffOrders();
  const requestsApi = useStaffRequests();
  const [selectedId, setSelectedId] = useState(null);
  const [cancelling, setCancelling] = useState(null);

  const { tables } = tablesApi;
  const activeByTable = useMemo(() => {
    const m = {};
    ordersApi.orders.filter((o) => ACTIVE.includes(o.status)).forEach((o) => { m[o.table_id] = (m[o.table_id] ?? 0) + 1; });
    return m;
  }, [ordersApi.orders]);
  const requestsByTable = useMemo(() => {
    const m = {};
    requestsApi.requests.forEach((r) => { m[r.table_id] = (m[r.table_id] ?? 0) + 1; });
    return m;
  }, [requestsApi.requests]);

  const selected = tables.find((t) => t.id === selectedId) ?? null;
  const tableOrders = selected
    ? ordersApi.orders.filter((o) => o.table_id === selected.id &&
        (ACTIVE.includes(o.status) || o.status === 'served' || (selected.session_started_at && o.created_at >= selected.session_started_at)))
    : [];
  const tableRequests = selected ? requestsApi.requests.filter((r) => r.table_id === selected.id) : [];

  const run = async (fn, ok) => { try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(e.message); } };
  const advance = (o, next) => run(() => ordersApi.setStatus(o.id, next), `Table ${o.table_number}: ${STATUS_LABEL[next].toLowerCase()}`);
  const onSetRequest = (r, status) => run(() => requestsApi.setStatus(r.id, status), status === 'resolved' ? `Table ${r.table_number} done` : `Table ${r.table_number}: on it`);

  if (tablesApi.loading || ordersApi.loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading floor" /></div>;
  if (tablesApi.error && tables.length === 0) return <div className="py-24 text-center text-coal-200"><p>{tablesApi.error}</p><button className="btn btn-ghost-dark mt-4" onClick={tablesApi.reload}>Try again</button></div>;

  const inUse = tables.filter((t) => ['occupied', 'ordering', 'bill'].includes(t.status)).length;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Floor</h1>
          <p className="text-sm text-coal-300">{inUse} of {tables.length} tables in use · {Object.values(activeByTable).reduce((a, b) => a + b, 0)} active orders · {requestsApi.requests.length} open requests</p>
        </div>
        <LiveBadge live={ordersApi.live} />
      </div>

      {tables.length === 0 ? (
        <p className="mt-16 text-center text-coal-200">No tables yet. An admin or manager can add them under Floor &amp; tables.</p>
      ) : (
        [...new Set(tables.map((t) => t.area))].map((area) => (
        <div key={area}>
        <h2 className="mt-5 font-display text-xl font-bold text-cream">{area}</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {tables.filter((t) => t.area === area).map((t) => {
            const meta = STATUS_META[t.status];
            return (
              <button
                key={t.id} onClick={() => setSelectedId(t.id)} aria-pressed={selectedId === t.id}
                className={cn('rounded-2xl border bg-coal-700 p-3.5 text-left transition hover:bg-coal-600', meta.border, selectedId === t.id && 'ring-2 ring-ember-500')}
              >
                <div className="flex items-center justify-between">
                  <span className="font-display text-2xl font-bold text-cream">{t.number}</span>
                  <StatusDot status={t.status} live={meta.live} />
                </div>
                <p className={cn('mt-1 text-xs font-semibold', meta.text)}>{meta.label}</p>
                <div className="mt-2 flex items-center gap-3 text-xs text-coal-300">
                  <span className="flex items-center gap-1"><Users size={12} /> {t.capacity}</span>
                  {activeByTable[t.id] > 0 && <span className="font-semibold text-ember-300">{activeByTable[t.id]} order{activeByTable[t.id] > 1 ? 's' : ''}</span>}
                  {requestsByTable[t.id] > 0 && <span className="flex items-center gap-1 font-semibold text-status-bill"><BellRing size={12} /> {requestsByTable[t.id]}</span>}
                </div>
              </button>
            );
          })}
        </div>
        </div>
        ))
      )}

      {selected && (
        <section className="mt-8 rounded-3xl border border-coal-500 bg-coal-800 p-4 sm:p-6" aria-label={`Table ${selected.number} activity`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-cream">Table {selected.number}</h2>
              <p className="flex items-center gap-1.5 text-xs text-coal-300">
                <Clock size={12} /> {selected.session_started_at ? `Seated ${ago(selected.session_started_at, now)}` : 'No active guest session'}
              </p>
            </div>
            <div>
              <label htmlFor="table-status" className="sr-only">Table status</label>
              <select
                id="table-status" className="input-dark" value={selected.status}
                onChange={(e) => run(() => tablesApi.updateTable(selected.id, { status: e.target.value }), `Table ${selected.number}: ${STATUS_META[e.target.value].label.toLowerCase()}`)}
              >
                {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
              </select>
            </div>
          </div>

          {tableRequests.length > 0 && (
            <ul className="mt-5 space-y-3">{tableRequests.map((r) => <RequestRow key={r.id} r={r} now={now} onSet={onSetRequest} />)}</ul>
          )}

          <h3 className="mb-3 mt-6 text-sm font-semibold uppercase tracking-wide text-coal-300">Orders this visit</h3>
          {tableOrders.length === 0 ? (
            <p className="text-sm text-coal-300">No orders yet from this table.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {tableOrders.map((o) => <OrderCard key={o.id} order={o} role={membership.role} now={now} onAdvance={advance} onCancel={setCancelling} />)}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(cancelling)} title="Cancel this order?" confirmLabel="Cancel order"
        message={cancelling && `Order #${cancelling.order_number} for Table ${cancelling.table_number} will be cancelled and the guest will see it. This can't be undone.`}
        onCancel={() => setCancelling(null)}
        onConfirm={() => { const o = cancelling; setCancelling(null); run(() => ordersApi.setStatus(o.id, 'cancelled'), `Order #${o.order_number} cancelled`); }}
      />
    </div>
  );
}
