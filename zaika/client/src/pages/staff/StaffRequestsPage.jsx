import { useState } from 'react';
import { BellRing, Check, Droplets, Loader2, Receipt, Sparkles, UserRound } from 'lucide-react';
import { useStaffRequests, REQUEST_LABEL } from '../../hooks/useStaffRequests.js';
import { useNow } from '../../hooks/useNow.js';
import { useToast } from '../../context/ToastContext.jsx';
import { ago } from '../../lib/orderFlow.js';
import { cn } from '../../lib/cn.js';
import LiveBadge from '../../components/staff/LiveBadge.jsx';

const ICON = { waiter: UserRound, water: Droplets, napkins: Sparkles, bill: Receipt };

export function RequestRow({ r, now, onSet }) {
  const [busy, setBusy] = useState(false);
  const Icon = ICON[r.type] ?? BellRing;
  const act = async (status) => { setBusy(true); try { await onSet(r, status); } finally { setBusy(false); } };
  return (
    <li className={cn('flex items-center gap-3 rounded-2xl border bg-coal-700 p-3.5', r.status === 'open' ? 'border-status-bill/60' : 'border-coal-500')}>
      <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', r.status === 'open' ? 'bg-status-bill/15 text-status-bill' : 'bg-coal-600 text-coal-200')}><Icon size={20} /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-cream">Table {r.table_number} · {REQUEST_LABEL[r.type]}</p>
        <p className="text-xs text-coal-300">{ago(r.created_at, now)}{r.status === 'acknowledged' && ' · on it'}{r.note && ` · “${r.note}”`}</p>
      </div>
      {busy ? <Loader2 size={18} className="animate-spin text-coal-300" /> : (
        <div className="flex gap-2">
          {r.status === 'open' && <button className="btn btn-ghost-dark !py-1.5 text-sm" onClick={() => act('acknowledged')}>On it</button>}
          <button className="btn btn-primary !py-1.5 text-sm" onClick={() => act('resolved')}><Check size={15} /> Done</button>
        </div>
      )}
    </li>
  );
}

export default function StaffRequestsPage() {
  const { requests, loading, error, live, reload, setStatus } = useStaffRequests();
  const toast = useToast();
  const now = useNow();
  const onSet = async (r, status) => {
    try { await setStatus(r.id, status); toast.success(status === 'resolved' ? `Table ${r.table_number} done` : `Table ${r.table_number}: on it`); }
    catch (e) { toast.error(e.message); }
  };

  if (loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading requests" /></div>;
  if (error && requests.length === 0) return <div className="py-24 text-center text-coal-200"><p>{error}</p><button className="btn btn-ghost-dark mt-4" onClick={reload}>Try again</button></div>;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Requests</h1>
          <p className="text-sm text-coal-300">Waiter calls, water, napkins and bill requests from guests</p>
        </div>
        <LiveBadge live={live} />
      </div>
      {requests.length === 0 ? (
        <div className="mt-16 text-center text-coal-200">
          <BellRing className="mx-auto mb-3 text-coal-400" size={34} />
          <p className="font-display text-xl font-bold text-cream">No open requests</p>
          <p className="mt-1 text-sm">When a guest taps “Call waiter”, it appears here instantly.</p>
        </div>
      ) : (
        <ul className="mt-5 space-y-3">{requests.map((r) => <RequestRow key={r.id} r={r} now={now} onSet={onSet} />)}</ul>
      )}
    </div>
  );
}
