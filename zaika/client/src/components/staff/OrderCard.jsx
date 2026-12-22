import { useState } from 'react';
import { Loader2, StickyNote } from 'lucide-react';
import { FLOW, STATUS_LABEL, STATUS_TONE, ago, canCancel } from '../../lib/orderFlow.js';
import { formatPaise, rupeesToPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';

/** One order with the next allowed action for this person's role. */
export default function OrderCard({ order, role, now, onAdvance, onCancel, compact = false }) {
  const [busy, setBusy] = useState(false);
  const step = FLOW[order.status];
  const urgent = order.status === 'pending' && now - new Date(order.created_at).getTime() > 3 * 60000;

  async function advance() {
    setBusy(true);
    try { await onAdvance(order, step.next); } finally { setBusy(false); }
  }

  return (
    <article className={cn('rounded-2xl border bg-coal-700 p-4', urgent ? 'border-status-ordering/70' : 'border-coal-500')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-bold text-cream">Table {order.table_number} <span className="text-sm font-normal text-coal-300">· #{order.order_number}</span></p>
          <p className="text-xs text-coal-300">{ago(order.created_at, now)}</p>
        </div>
        <span className={cn('rounded-full px-3 py-1 text-xs font-bold', STATUS_TONE[order.status])}>{STATUS_LABEL[order.status]}</span>
      </div>

      <ul className="mt-3 divide-y divide-coal-600 border-t border-coal-600 text-sm">
        {order.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3 py-1.5 text-coal-200">
            <span><span className="font-semibold tabular-nums text-cream">{i.quantity}×</span> {i.item_name}</span>
            {!compact && <span className="tabular-nums text-coal-300">{formatPaise(rupeesToPaise(i.line_total))}</span>}
          </li>
        ))}
      </ul>

      {order.notes && (
        <p className="mt-2 flex items-start gap-2 rounded-lg bg-ember-500/10 px-3 py-2 text-sm text-ember-200">
          <StickyNote size={15} className="mt-0.5 shrink-0" /> {order.notes}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-cream tabular-nums">{formatPaise(rupeesToPaise(order.total_amount))}</p>
        <div className="flex gap-2">
          {canCancel(role, order.status) && (
            <button className="btn btn-ghost-dark !py-1.5 text-sm text-status-bill" onClick={() => onCancel(order)}>Cancel</button>
          )}
          {step && (
            <button className="btn btn-primary !py-1.5 text-sm" onClick={advance} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : step.action}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
