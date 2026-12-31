import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ClipboardList, Loader2, Wifi, WifiOff } from 'lucide-react';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { ORDER_STATUS, STEPS } from '../../config/orderStatus.js';
import { formatPaise, rupeesToPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';
import { supabase } from '../../lib/supabaseClient.js';
import AddMore from '../../components/customer/AddMore.jsx';
import FamilyTime from '../../components/family/FamilyTime.jsx';

const TONE = {
  wait: 'bg-status-ordering/15 text-status-ordering',
  go: 'bg-ember-500/15 text-ember-600',
  done: 'bg-status-available/15 text-status-available',
  bad: 'bg-status-bill/15 text-status-bill',
};

function Rating({ orderId }) {
  const { token } = useParams();
  const [stars, setStars] = useState(0);
  const [note, setNote] = useState('How was the food?');

  async function rate(n) {
    const { error } = await supabase.rpc('rate_order', { p_token: token, p_order_id: orderId, p_rating: n });
    if (error) { setNote('Could not save your rating. Please try again.'); return; }
    setStars(n); setNote('Thank you for rating.');
  }

  return (
    <div className="mt-3 border-t border-cream-line pt-3 text-center">
      <p className="text-sm font-semibold text-ink" aria-live="polite">{note}</p>
      <div className="mt-1 flex justify-center">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => rate(n)} aria-label={`${n} out of 5 stars`} aria-pressed={stars === n}
            className={cn('px-2 text-3xl', n <= stars ? 'text-ember-500' : 'text-ink-faint')}>{n <= stars ? '★' : '☆'}</button>
        ))}
      </div>
    </div>
  );
}

const SCENES = {
  pending: { icon: '📝', extra: '✏️', move: 'wiggle', text: 'Your waiter is noting your order' },
  accepted: { icon: '👨‍🍳', extra: '🥕', move: 'bob', text: 'The chef has your order' },
  preparing: { icon: '🍳', extra: '🔥', move: 'shake', text: 'Sizzling in the pan' },
  ready: { icon: '🛎️', extra: '✨', move: 'ring', text: 'Ready! On its way to you' },
  served: { icon: '🍽️', extra: '😋', move: 'bob', text: 'Served. Enjoy your meal!' },
};

const SCENE_CSS = `
@keyframes zk-wiggle { 50% { transform: rotate(-9deg); } }
@keyframes zk-bob { 50% { transform: translateY(-10px); } }
@keyframes zk-shake { 25% { transform: translateX(-6px) rotate(-8deg); } 75% { transform: translateX(6px) rotate(8deg); } }
@keyframes zk-ring { 20%, 60% { transform: rotate(16deg); } 40%, 80% { transform: rotate(-16deg); } }
@keyframes zk-rise { from { transform: translateY(8px); opacity: 0; } 40% { opacity: 1; } to { transform: translateY(-18px); opacity: 0; } }
.zk-main { display: inline-block; animation: 1.2s ease-in-out infinite; }
.zk-extra { display: inline-block; animation: zk-rise 1.6s ease-out infinite; }
@media (prefers-reduced-motion: reduce) { .zk-main, .zk-extra { animation: none !important; } }
`;

/** A small animated picture of what is happening to the order right now. */
function CookingScene({ status }) {
  const scene = SCENES[status] ?? (status === 'completed' ? SCENES.served : null);
  if (!scene) return null;
  return (
    <div className="mt-3 rounded-xl bg-cream-deep py-3 text-center">
      <style>{SCENE_CSS}</style>
      <div aria-hidden="true">
        <span className="zk-main text-5xl" style={{ animationName: `zk-${scene.move}` }}>{scene.icon}</span>
        <span className="zk-extra text-2xl">{scene.extra}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-ink" aria-live="polite">{scene.text}</p>
    </div>
  );
}

function Progress({ step }) {
  return (
    <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label="Order progress">
      {STEPS.map((label, i) => (
        <li key={label} className="text-center">
          <div className={cn('h-1.5 rounded-full transition-colors duration-500', i <= step ? 'bg-ember-500' : 'bg-cream-deep')} />
          <span className={cn('mt-1 block text-[10px] font-semibold', i <= step ? 'text-ink' : 'text-ink-faint')}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

function OrderCard({ order, highlight }) {
  const meta = ORDER_STATUS[order.status] ?? ORDER_STATUS.pending;
  const time = new Date(order.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  return (
    <li className={cn('card-light p-4', highlight && 'ring-2 ring-ember-500/40')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-bold text-ink">Order #{order.order_number}</p>
          <p className="text-xs text-ink-faint">Placed at {time}</p>
        </div>
        <span className={cn('rounded-full px-3 py-1 text-xs font-bold', TONE[meta.tone])} aria-live="polite">{meta.label}</span>
      </div>

      <CookingScene status={order.status} />

      {meta.step >= 0 && <Progress step={meta.step} />}
      <p className="mt-2 text-sm text-ink-soft">{meta.hint}</p>

      <ul className="mt-3 divide-y divide-cream-line border-t border-cream-line text-sm">
        {order.items.map((it, i) => (
          <li key={i} className="flex justify-between py-1.5">
            <span className="text-ink"><span className="font-semibold tabular-nums">{it.quantity}×</span> {it.name}</span>
            <span className="tabular-nums text-ink-soft">{formatPaise(rupeesToPaise(it.line_total))}</span>
          </li>
        ))}
      </ul>
      <div className="mt-1 flex justify-between border-t border-cream-line pt-2 text-sm font-bold text-ink">
        <span>Total (incl. tax)</span><span className="tabular-nums">{formatPaise(rupeesToPaise(order.total_amount))}</span>
      </div>
      {['served', 'completed'].includes(order.status) && <Rating orderId={order.id} />}
    </li>
  );
}

export default function OrdersPage() {
  const [playing, setPlaying] = useState(false);
  const { token } = useParams();
  const { state } = useLocation();
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (!state?.justPlaced) return undefined;
    // Open once, shortly after the order is placed, so the confirmation is seen first.
    const key = `zaika-suggested-${state.justPlaced}`;
    try { if (sessionStorage.getItem(key)) return undefined; } catch { /* private mode */ }
    const timer = setTimeout(() => { setAdding(true); try { sessionStorage.setItem(key, '1'); } catch { /* private mode */ } }, 1500);
    return () => clearTimeout(timer);
  }, [state?.justPlaced]);
  const { orders, live, refreshOrders } = useTableSession();

  return (
    <div>
      <div className="flex items-end justify-between">
        <h1 className="font-display text-3xl font-bold text-ink">Your orders</h1>
        <span className={cn('flex items-center gap-1 text-xs font-semibold', live ? 'text-status-available' : 'text-ink-faint')}>
          {live ? <><Wifi size={14} /> Live</> : <><WifiOff size={14} /> Updating every few seconds</>}
        </span>
      </div>

      {!orders.loaded ? (
        <div className="mt-16 flex justify-center"><Loader2 className="animate-spin text-ember-500" aria-label="Loading orders" /></div>
      ) : orders.error && orders.list.length === 0 ? (
        <div className="mt-16 text-center text-ink-soft">
          <p className="font-semibold text-ink">{orders.error}</p>
          <button className="btn btn-ghost-light mt-4" onClick={refreshOrders}>Try again</button>
        </div>
      ) : orders.list.length === 0 ? (
        <div className="mt-16 text-center text-ink-soft">
          <ClipboardList className="mx-auto mb-3 text-ink-faint" size={34} />
          <p className="font-display text-xl font-bold text-ink">No orders yet</p>
          <p className="mt-1 text-sm">Orders you place from this table appear here, with live status.</p>
          <Link to={`/t/${token}`} className="btn btn-primary mt-5">Browse menu</Link>
        </div>
      ) : (
        <>
          {orders.error && <p role="alert" className="mt-3 text-xs text-status-bill">{orders.error} Showing the last known status.</p>}
          <ul className="mt-4 space-y-4">
            {orders.list.map((o) => <OrderCard key={o.id} order={o} highlight={state?.justPlaced === o.id} />)}
          </ul>
          <button type="button" className="btn btn-ghost-light mt-6 w-full !py-3" onClick={() => setAdding(true)}>➕ Add something more</button>
          {adding && <AddMore onClose={() => setAdding(false)} />}
          <button type="button" className="btn btn-primary mt-3 w-full !py-4 text-lg" onClick={() => setPlaying(true)}>👨‍👩‍👧 Enjoy Family Time</button>
          {playing && <FamilyTime onClose={() => setPlaying(false)} />}
        </>
      )}
    </div>
  );
}
