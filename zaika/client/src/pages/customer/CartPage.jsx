import { useRef, useState } from 'react';
import { cn } from '../../lib/cn.js';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Loader2, ShoppingBag, Trash2 } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { placeOrder } from '../../lib/guestApi.js';
import { formatPaise } from '../../lib/money.js';
import QtyStepper from '../../components/customer/QtyStepper.jsx';
import VegMark from '../../components/customer/VegMark.jsx';

function Row({ label, value, strong }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-bold text-ink' : 'text-sm text-ink-soft'}`}>
      <span>{label}</span><span className="tabular-nums">{value}</span>
    </div>
  );
}

export default function CartPage() {
  const { lines, totals, add, decrement, remove, clear } = useCart();
  const { token } = useParams();
  const { restaurant, refreshOrders } = useTableSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const inFlight = useRef(false); // blocks double taps before React re-renders

  const pct = (r) => `${(Number(r) * 100).toFixed(1).replace(/\.0$/, '')}%`;

  async function submit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const order = await placeOrder(token, lines.map((l) => ({ menu_item_id: l.item.id, quantity: l.qty })), notes);
      clear();
      toast.success(`Order #${order.order_number} placed`);
      refreshOrders();
      navigate(`/t/${token}/orders`, { state: { justPlaced: order.id } });
    } catch (e) {
      setError(e.message);
      toast.error(e.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (lines.length === 0) {
    return (
      <div className="mt-16 text-center text-ink-soft">
        <ShoppingBag className="mx-auto mb-3 text-ink-faint" size={34} />
        <p className="font-display text-xl font-bold text-ink">Your cart is empty</p>
        <p className="mt-1 text-sm">Add a few dishes from the menu to get started.</p>
        <Link to={`/t/${token}`} className="btn btn-primary mt-5">Browse menu</Link>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-end justify-between">
        <h1 className="font-display text-3xl font-bold text-ink">Your cart</h1>
        <button onClick={clear} className="flex items-center gap-1 text-sm font-semibold text-ink-faint hover:text-status-bill">
          <Trash2 size={15} /> Clear
        </button>
      </div>

      <ul className="mt-4 space-y-3">
        {lines.map(({ item, qty }) => (
          <li key={item.id} className="card-light flex items-center gap-3 p-3.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <VegMark veg={item.is_veg} />
                <p className="truncate font-semibold text-ink">{item.name}</p>
              </div>
              <p className="mt-0.5 text-sm text-ink-soft">{formatPaise(item.price * 100)} each</p>
            </div>
            <QtyStepper qty={qty} name={item.name} onInc={() => add(item)} onDec={() => decrement(item.id)} />
            <p className="w-16 text-right font-semibold tabular-nums text-ink">{formatPaise(item.price * 100 * qty)}</p>
            <button onClick={() => remove(item.id)} aria-label={`Remove ${item.name}`} className="text-ink-faint hover:text-status-bill">
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>

      <section className="card-light mt-5 space-y-2 p-4" aria-label="Bill summary">
        <Row label="Subtotal" value={formatPaise(totals.subtotal)} />
        <Row label={`CGST (${pct(restaurant.cgst_rate)})`} value={formatPaise(totals.cgst)} />
        <Row label={`SGST (${pct(restaurant.sgst_rate)})`} value={formatPaise(totals.sgst)} />
        <div className="border-t border-cream-line pt-2">
          <Row strong label="Total" value={formatPaise(totals.total)} />
        </div>
      </section>

      <label className="mt-5 block text-sm font-semibold text-ink" htmlFor="order-notes">Notes for the kitchen <span className="font-normal text-ink-faint">(optional)</span></label>
      <div className="mt-2 flex flex-wrap gap-2">
        {[['Less spicy', 'कमी तिखट'], ['Extra spicy', 'जास्त तिखट'], ['No onion', 'कांदा नको'], ['No garlic', 'लसूण नको'], ['Jain', 'जैन']].map(([en, mr]) => {
          const parts = notes.split(', ').filter(Boolean);
          const on = parts.includes(en);
          return (
            <button key={en} type="button" aria-pressed={on} onClick={() => setNotes((on ? parts.filter((x) => x !== en) : [...parts, en]).join(', '))}
              className={cn('rounded-full border px-3 py-1.5 text-sm font-medium', on ? 'border-ember-500 bg-ember-500 text-white' : 'border-cream-line bg-cream-card text-ink')}>{en} · {mr}</button>
          );
        })}
      </div>
      <textarea
        id="order-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2}
        placeholder="Less spicy, no onion…" className="input-light mt-1.5 resize-none"
      />

      {error && <p role="alert" className="mt-3 rounded-xl bg-status-bill/10 px-3 py-2 text-sm font-medium text-status-bill">{error}</p>}

      <button className="btn btn-primary-glow mt-4 w-full !py-3.5" onClick={submit} disabled={submitting}>
        {submitting ? <><Loader2 size={18} className="animate-spin" /> Placing order…</> : `Place order · ${formatPaise(totals.total)}`}
      </button>
      <p className="mt-2 text-center text-xs text-ink-faint">Prices and taxes are confirmed by the restaurant when you place the order.</p>
    </div>
  );
}
