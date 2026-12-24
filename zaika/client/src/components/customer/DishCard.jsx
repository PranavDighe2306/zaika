import { Plus } from 'lucide-react';
import { useCart } from '../../context/CartContext.jsx';
import { formatPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';
import DishImage from './DishImage.jsx';
import QtyStepper from './QtyStepper.jsx';
import VegMark from './VegMark.jsx';

export default function DishCard({ item, mr }) {
  const { qtyOf, add, decrement } = useCart();
  const qty = qtyOf(item.id);

  return (
    <article className={cn('card-light flex gap-4 p-3.5', !item.is_available && 'opacity-60')}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <VegMark veg={item.is_veg} />
          <h3 className="truncate font-display text-lg font-bold leading-tight text-ink">{(mr && item.name_mr) || item.name}</h3>
        </div>
        <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{item.description}</p>
        <p className="mt-2 text-base font-semibold text-ink">{formatPaise(item.price * 100)}</p>
      </div>

      <div className="flex w-28 shrink-0 flex-col items-center gap-2">
        <DishImage item={item} className="h-24 w-28 rounded-xl" />
        {!item.is_available ? (
          <span className="text-xs font-semibold text-ink-faint">{mr ? 'आज उपलब्ध नाही' : 'Unavailable today'}</span>
        ) : qty > 0 ? (
          <QtyStepper qty={qty} name={item.name} onInc={() => add(item)} onDec={() => decrement(item.id)} />
        ) : (
          <button onClick={() => add(item)} className="btn btn-ghost-light w-full !py-2 text-ember-600">
            <Plus size={16} /> {mr ? 'जोडा' : 'Add'}
          </button>
        )}
      </div>
    </article>
  );
}
