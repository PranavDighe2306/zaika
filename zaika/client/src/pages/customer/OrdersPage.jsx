import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ClipboardList, Loader2, Wifi, WifiOff } from 'lucide-react';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { ORDER_STATUS, STEPS } from '../../config/orderStatus.js';
import { formatPaise, rupeesToPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';
import { supabase } from '../../lib/supabaseClient.js';
import WaiterDash from './WaiterDash.jsx';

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
    <section className="card-light mt-3 p-4" aria-labelledby="game-title">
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

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const winner = (b) => LINES.map(([x, y, z]) => (b[x] && b[x] === b[y] && b[x] === b[z] ? b[x] : null)).find(Boolean);

/** The phone's move: win if it can, else block, else usually the centre or a random square. */
function phoneMove(board) {
  const free = board.map((v, i) => (v ? null : i)).filter((i) => i !== null);
  const finishes = (mark) => free.find((i) => winner(board.map((v, j) => (j === i ? mark : v))) === mark);
  return finishes('O') ?? finishes('X') ?? (free.includes(4) && Math.random() < 0.6 ? 4 : free[Math.floor(Math.random() * free.length)]);
}

function TicTacToe() {
  const [board, setBoard] = useState(Array(9).fill(''));
  const won = winner(board);
  const over = won || board.every(Boolean);

  function play(i) {
    if (over || board[i]) return;
    const next = board.map((v, j) => (j === i ? 'X' : v));
    if (!winner(next) && next.some((v) => !v)) next[phoneMove(next)] = 'O';
    setBoard(next);
  }

  return (
    <section className="card-light mt-3 p-4" aria-labelledby="ttt-title">
      <h2 id="ttt-title" className="font-display text-xl font-bold text-ink">Three in a row</h2>
      <p className="text-sm text-ink-soft" aria-live="polite">
        {won === 'X' ? 'You won.' : won === 'O' ? 'The phone won.' : over ? 'It’s a draw.' : 'You are X. Your turn.'}
      </p>
      <div className="mx-auto mt-3 grid max-w-64 grid-cols-3 gap-2">
        {board.map((v, i) => (
          <button key={i} type="button" onClick={() => play(i)} aria-label={`Square ${i + 1}${v ? `, ${v}` : ''}`}
            className={cn('aspect-square rounded-xl bg-cream-deep text-3xl font-bold', v === 'X' ? 'text-ember-600' : 'text-ink')}>{v}</button>
        ))}
      </div>
      <button type="button" className="btn btn-ghost-light mt-3 w-full" onClick={() => setBoard(Array(9).fill(''))}>{over ? 'Play again' : 'Start over'}</button>
    </section>
  );
}

function Games() {
  const [game, setGame] = useState('match');
  return (
    <div className="mt-6">
      <div className="flex gap-2">
        {[['match', 'Match the dishes'], ['ttt', 'Three in a row'], ['dash', 'Waiter Dash']].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={game === id} onClick={() => setGame(id)}
            className={cn('flex-1 rounded-full border px-3 py-2 text-sm font-semibold', game === id ? 'border-ember-500 bg-ember-500 text-white' : 'border-cream-line bg-cream-card text-ink-soft')}>{label}</button>
        ))}
      </div>
      {game === 'match' && <WaitingGame />}
      {game === 'ttt' && <TicTacToe />}
      {game === 'dash' && <WaiterDash />}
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
          {orders.list.some((o) => WAITING.includes(o.status)) && <Games />}
        </>
      )}
    </div>
  );
}
