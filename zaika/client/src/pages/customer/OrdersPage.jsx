import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ClipboardList, Loader2, Wifi, WifiOff } from 'lucide-react';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { ORDER_STATUS, STEPS } from '../../config/orderStatus.js';
import { formatPaise, rupeesToPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';

const TONE = {
  wait: 'bg-status-ordering/15 text-status-ordering',
  go: 'bg-ember-500/15 text-ember-600',
  done: 'bg-status-available/15 text-status-available',
  bad: 'bg-status-bill/15 text-status-bill',
};

const WAITING = ['pending', 'accepted', 'preparing', 'ready'];
const DISHES = [['🍛', 'curry'], ['🥟', 'dumpling'], ['🍚', 'rice'], ['🍨', 'ice cream'], ['🥭', 'mango'], ['☕', 'tea']];

const deal = () => [...DISHES, ...DISHES]
  .map(([icon, name]) => ({ icon, name, sort: Math.random() }))
  .sort((a, b) => a.sort - b.sort);

/** Find-the-pairs game to pass the time until the food arrives. Runs entirely on the guest's phone. */
function WaitingGame() {
  const [cards, setCards] = useState(deal);
  const [open, setOpen] = useState([]);
  const [found, setFound] = useState([]);
  const [tries, setTries] = useState(0);
  const won = found.length === DISHES.length;

  useEffect(() => {
    if (open.length < 2) return undefined;
    const [a, b] = open;
    const match = cards[a].name === cards[b].name;
    const id = setTimeout(() => {
      if (match) setFound((f) => [...f, cards[a].name]);
      setOpen([]);
    }, match ? 250 : 800);
    return () => clearTimeout(id);
  }, [open, cards]);

  function flip(i) {
    if (open.length === 2 || open.includes(i) || found.includes(cards[i].name)) return;
    if (open.length === 1) setTries((t) => t + 1);
    setOpen([...open, i]);
  }

  function restart() { setCards(deal()); setOpen([]); setFound([]); setTries(0); }

  return (
    <section className="card-light mt-6 p-4" aria-labelledby="game-title">
      <h2 id="game-title" className="font-display text-xl font-bold text-ink">Match the dishes</h2>
      <p className="text-sm text-ink-soft" aria-live="polite">
        {won ? `All pairs found in ${tries} tries.` : `Find the pairs while you wait. Tries: ${tries}`}
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {cards.map((c, i) => {
          const shown = open.includes(i) || found.includes(c.name);
          return (
            <button key={i} type="button" onClick={() => flip(i)} aria-label={shown ? c.name : `Hidden card ${i + 1}`}
              className={cn('aspect-square rounded-xl text-3xl transition-colors', shown ? 'bg-cream-deep' : 'bg-ember-500')}>
              <span aria-hidden="true">{shown ? c.icon : ''}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="btn btn-ghost-light mt-3 w-full" onClick={restart}>{won ? 'Play again' : 'Start over'}</button>
    </section>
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
    </li>
  );
}

export default function OrdersPage() {
  const { token } = useParams();
  const { state } = useLocation();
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
          {orders.list.some((o) => WAITING.includes(o.status)) && <WaitingGame />}
        </>
      )}
    </div>
  );
}
