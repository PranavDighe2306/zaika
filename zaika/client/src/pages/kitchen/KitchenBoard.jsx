import { useState } from 'react';
import { ChefHat, Loader2, StickyNote } from 'lucide-react';
import { useKitchen } from '../../hooks/useKitchen.js';
import { useNow } from '../../hooks/useNow.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { STATIONS, formatTimer, timerTone } from '../../lib/kitchen.js';
import { cn } from '../../lib/cn.js';
import LiveBadge from '../../components/staff/LiveBadge.jsx';

const COLUMNS = [
  { id: 'new', title: 'New', empty: 'Nothing waiting.' },
  { id: 'preparing', title: 'Preparing', empty: 'Nothing on the stove.' },
  { id: 'ready', title: 'Ready for pickup', empty: 'Nothing waiting for the waiter.' },
];
const STATION_LABEL = Object.fromEntries(STATIONS.map((s) => [s.id, s.label]));

function Ticket({ t, now, onAdvance }) {
  const [busy, setBusy] = useState(false);
  // Waiting tickets time from the order; cooking tickets from when the station started; ready ones are frozen.
  const from = t.state === 'preparing' && t.startedAt ? new Date(t.startedAt).getTime() : new Date(t.order.created_at).getTime();
  const to = t.state === 'ready' && t.readyAt ? new Date(t.readyAt).getTime() : now;
  const elapsed = to - from;
  const tone = t.state === 'ready' ? { text: 'text-coal-300', ring: 'border-coal-500', label: '' } : timerTone(now - new Date(t.order.created_at).getTime());

  async function go(next) { setBusy(true); try { await onAdvance(t, next); } finally { setBusy(false); } }

  return (
    <article className={cn('rounded-2xl border-2 bg-coal-700 p-4', tone.ring)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-2xl font-bold leading-none text-cream">Table {t.order.table_number}</p>
          <p className="mt-1 text-xs text-coal-300">Order #{t.order.order_number} · {STATION_LABEL[t.station]} · {new Date(t.order.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
        </div>
        <div className="text-right">
          <p className={cn('font-mono text-xl font-bold tabular-nums', tone.text)} aria-label={`Timer ${formatTimer(elapsed)}`}>{formatTimer(elapsed)}</p>
          {tone.label && <p className={cn('text-[11px] font-semibold uppercase tracking-wide', tone.text)}>{tone.label}</p>}
        </div>
      </div>

      <ul className="mt-3 space-y-1 border-t border-coal-600 pt-3">
        {t.items.map((i) => (
          <li key={i.id} className="flex items-baseline gap-2 text-cream">
            <span className="w-8 shrink-0 text-lg font-bold tabular-nums text-ember-300">{i.quantity}×</span>
            <span className="text-base">{i.item_name}</span>
          </li>
        ))}
      </ul>

      {t.order.notes && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-ember-500/10 px-3 py-2 text-sm text-ember-200">
          <StickyNote size={15} className="mt-0.5 shrink-0" /> {t.order.notes}
        </p>
      )}

      {t.state !== 'ready' && (
        <button className="btn btn-primary mt-4 w-full !py-3 text-base" disabled={busy} onClick={() => go(t.state === 'new' ? 'preparing' : 'ready')}>
          {busy ? <Loader2 size={18} className="animate-spin" /> : t.state === 'new' ? 'Start preparing' : 'Mark ready'}
        </button>
      )}
    </article>
  );
}

export default function KitchenBoard() {
  const { membership } = useAuth();
  const { tickets, loading, error, live, reload, advance } = useKitchen();
  const toast = useToast();
  const now = useNow(1000);
  // A cook assigned to one station only sees that station; everyone else can pick.
  const locked = membership.role === 'kitchen' ? membership.station : null;
  const [station, setStation] = useState(locked ?? 'all');

  const stations = locked ? STATIONS.filter((s) => s.id === locked) : STATIONS;
  const shown = tickets.filter((t) => station === 'all' || t.station === station);
  const countFor = (id) => tickets.filter((t) => t.state !== 'ready' && (id === 'all' || t.station === id)).length;
  const onAdvance = async (t, next) => {
    try { await advance(t, next); toast.success(`Table ${t.order.table_number}: ${next === 'preparing' ? 'started' : 'ready for pickup'}`); }
    catch (e) { toast.error(e.message); }
  };

  if (loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading kitchen" /></div>;
  if (error && tickets.length === 0) return <div className="py-24 text-center text-coal-200"><p>{error}</p><button className="btn btn-ghost-dark mt-4" onClick={reload}>Try again</button></div>;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Kitchen</h1>
          <p className="text-sm text-coal-300">Timers turn amber after 10 min and red after 20 min</p>
        </div>
        <LiveBadge live={live} />
      </div>

      {!locked && (
        <div className="mt-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Station">
          {[{ id: 'all', label: 'All stations' }, ...stations].map((s) => (
            <button key={s.id} role="tab" aria-selected={station === s.id} onClick={() => setStation(s.id)}
              className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors',
                station === s.id ? 'border-ember-500 bg-ember-500 text-white' : 'border-coal-500 bg-coal-700 text-coal-200 hover:bg-coal-600')}>
              {s.label} <span className="opacity-70">{countFor(s.id)}</span>
            </button>
          ))}
        </div>
      )}
      {locked && <p className="mt-4 text-sm font-semibold text-ember-300">{STATION_LABEL[locked]} station</p>}

      {shown.length === 0 ? (
        <div className="mt-16 text-center text-coal-200">
          <ChefHat className="mx-auto mb-3 text-coal-400" size={36} />
          <p className="font-display text-xl font-bold text-cream">All clear</p>
          <p className="mt-1 text-sm">New tickets appear here the moment an order is placed.</p>
        </div>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-3">
          {COLUMNS.map((c) => {
            const list = shown.filter((t) => t.state === c.id)
              .sort((a, b) => new Date(a.order.created_at) - new Date(b.order.created_at));
            return (
              <section key={c.id} aria-label={c.title}>
                <h2 className="mb-3 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-coal-300">
                  {c.title} <span className="rounded-full bg-coal-700 px-2 py-0.5 text-xs">{list.length}</span>
                </h2>
                <div className="space-y-3">
                  {list.length === 0 && <p className="rounded-2xl border border-dashed border-coal-600 p-5 text-center text-sm text-coal-400">{c.empty}</p>}
                  {list.map((t) => <Ticket key={t.key} t={t} now={now} onAdvance={onAdvance} />)}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
