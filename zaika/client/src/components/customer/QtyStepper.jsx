import { Minus, Plus } from 'lucide-react';

export default function QtyStepper({ qty, onInc, onDec, name }) {
  return (
    <div className="inline-flex items-center rounded-xl bg-ember-500 text-white shadow-glow">
      <button onClick={onDec} className="grid h-9 w-9 place-items-center rounded-l-xl hover:bg-ember-600" aria-label={`Remove one ${name}`}>
        <Minus size={16} />
      </button>
      <span className="min-w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
      <button onClick={onInc} className="grid h-9 w-9 place-items-center rounded-r-xl hover:bg-ember-600" aria-label={`Add one ${name}`}>
        <Plus size={16} />
      </button>
    </div>
  );
}
