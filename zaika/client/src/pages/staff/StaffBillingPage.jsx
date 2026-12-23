import { useEffect, useState } from 'react';
import { Ban, BadgeCheck, Banknote, QrCode, FilePlus2, Loader2, Percent, Printer, Receipt, RefreshCw } from 'lucide-react';
import { useBilling } from '../../hooks/useBilling.js';
import { supabase } from '../../lib/supabaseClient.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatRupees, rupeesToPaise } from '../../lib/money.js';
import { ago, friendlyDbError } from '../../lib/orderFlow.js';
import { useNow } from '../../hooks/useNow.js';
import { cn } from '../../lib/cn.js';
import LiveBadge from '../../components/staff/LiveBadge.jsx';
import Modal from '../../components/ui/Modal.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { BillReceipt, PrintCopy } from '../../components/billing/BillReceipt.jsx';

const METHOD = { cash: 'Cash', card: 'Card', upi: 'UPI' };

function ReceiptModal({ bill, restaurant, onClose }) {
  const [printing, setPrinting] = useState(false);
  useEffect(() => { if (printing) { window.print(); setPrinting(false); } }, [printing]);
  const view = <BillReceipt restaurant={restaurant} tableNumber={bill.table_number} bill={bill} lines={bill.lines} />;
  return (
    <Modal open onClose={onClose} title={`Bill #${bill.bill_number}`}>
      <div className="max-h-[60vh] overflow-y-auto rounded-xl">{view}</div>
      <div className="mt-4 flex justify-end gap-3">
        <button className="btn btn-ghost-dark" onClick={onClose}>Close</button>
        <button className="btn btn-primary" onClick={() => setPrinting(true)}><Printer size={16} /> Print</button>
      </div>
      {printing && <PrintCopy>{view}</PrintCopy>}
    </Modal>
  );
}

function CashModal({ bill, onConfirm, onClose }) {
  const [tendered, setTendered] = useState('');
  const [busy, setBusy] = useState(false);
  const due = rupeesToPaise(bill.total_amount);
  const paid = tendered === '' ? null : rupeesToPaise(tendered);
  const short = paid !== null && paid < due;
  async function confirm() { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }
  return (
    <Modal open onClose={onClose} title={`Cash · Table ${bill.table_number}`}>
      <p className="text-sm text-coal-300">Amount due</p>
      <p className="font-display text-4xl font-bold text-cream tabular-nums">{formatRupees(bill.total_amount)}</p>
      <label htmlFor="tendered" className="mt-5 block text-sm font-medium text-coal-200">Cash received (optional, to work out change)</label>
      <input id="tendered" data-autofocus type="number" inputMode="decimal" min="0" step="0.01" className="input-dark mt-1.5" value={tendered} onChange={(e) => setTendered(e.target.value)} />
      {paid !== null && (
        <p className={cn('mt-2 text-sm font-semibold', short ? 'text-status-bill' : 'text-status-available')}>
          {short ? `Short by ${formatRupees((due - paid) / 100)}` : `Change to return: ${formatRupees((paid - due) / 100)}`}
        </p>
      )}
      <p className="mt-4 text-xs text-coal-300">Only confirm once the cash is in your hand. This closes the bill and the table moves to Cleaning.</p>
      <div className="mt-5 flex justify-end gap-3">
        <button className="btn btn-ghost-dark" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || short} onClick={confirm}>{busy ? <Loader2 size={16} className="animate-spin" /> : 'Cash received'}</button>
      </div>
    </Modal>
  );
}

function GenerateModal({ title, defaultDiscount = 0, subtotal, canDiscount, confirmLabel, onConfirm, onClose }) {
  const [discount, setDiscount] = useState(defaultDiscount ? String(defaultDiscount) : '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    const d = discount === '' ? 0 : Number(discount);
    if (Number.isNaN(d) || d < 0) return setError('Enter a discount of 0 or more.');
    if (d > subtotal) return setError('Discount cannot be more than the subtotal.');
    setBusy(true); setError(null);
    try { await onConfirm(canDiscount ? d : null); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Modal open onClose={onClose} title={title}>
      <p className="text-sm text-coal-300">Subtotal before tax: <span className="font-semibold text-cream">{formatRupees(subtotal)}</span></p>
      {canDiscount ? (
        <>
          <label htmlFor="disc" className="mt-4 block text-sm font-medium text-coal-200">Discount in ₹ (optional)</label>
          <input id="disc" data-autofocus type="number" inputMode="decimal" min="0" step="0.01" className="input-dark mt-1.5" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          <p className="mt-1 text-xs text-coal-300">Tax is worked out on the amount after discount.</p>
        </>
      ) : <p className="mt-3 text-xs text-coal-300">Discounts can only be applied by a manager or admin.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-status-bill">{error}</p>}
      <div className="mt-5 flex justify-end gap-3">
        <button className="btn btn-ghost-dark" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={confirm}>{busy ? <Loader2 size={16} className="animate-spin" /> : confirmLabel}</button>
      </div>
    </Modal>
  );
}

export default function StaffBillingPage() {
  const { membership } = useAuth();
  const billing = useBilling();
  const toast = useToast();
  const now = useNow();
  const [dialog, setDialog] = useState(null);     // { type: 'receipt'|'cash'|'generate'|'discount'|'void', ... }
  const canDiscount = ['admin', 'manager'].includes(membership.role);
  const restaurant = { name: membership.restaurant?.name ?? 'Restaurant', city: membership.restaurant?.city };
  const close = () => setDialog(null);
  const attempt = async (fn, ok) => { try { await fn(); if (ok) toast.success(ok); close(); } catch (e) { toast.error(e.message); } };

  if (billing.loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading billing" /></div>;
  if (billing.error && billing.bills.length === 0 && billing.tables.length === 0) {
    return <div className="py-24 text-center text-coal-200"><p>{billing.error}</p><button className="btn btn-ghost-dark mt-4" onClick={billing.reload}>Try again</button></div>;
  }
  const recordUpi = async (billId) => {
    const { error } = await supabase.rpc('record_upi_payment', { p_bill_id: billId });
    if (error) throw friendlyDbError(error);
    await billing.reload();
  };
  const subtotalOf = (orders) => orders.reduce((s, o) => s + o.subtotal, 0);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Billing</h1>
          <p className="text-sm text-coal-300">Record cash, or UPI paid to the restaurant’s scanner, here. Online payments are confirmed automatically.</p>
        </div>
        <LiveBadge live={billing.live} />
      </div>

      <Section title="Ready to bill" count={billing.readyToBill.length} empty="No tables are waiting for a bill.">
        {billing.readyToBill.map(({ table, orders }) => (
          <Card key={table.id}>
            <Head title={`Table ${table.number}`} sub={`${orders.length} order${orders.length > 1 ? 's' : ''} · ${formatRupees(subtotalOf(orders))} before tax${table.status === 'bill' ? ' · guest asked for the bill' : ''}`} flag={table.status === 'bill'} />
            <button className="btn btn-primary mt-3 w-full" onClick={() => setDialog({ type: 'generate', table, orders })}><FilePlus2 size={16} /> Generate bill</button>
          </Card>
        ))}
      </Section>

      <Section title="Open bills" count={billing.open.length} empty="No open bills.">
        {billing.open.map((b) => (
          <Card key={b.id}>
            <Head title={`Table ${b.table_number} · Bill #${b.bill_number}`} sub={`${formatRupees(b.total_amount)}${b.discount > 0 ? ` (after ₹${b.discount} discount)` : ''} · ${ago(b.created_at, now)}`} />
            {b.onlinePending && <p className="mt-2 rounded-lg bg-status-ordering/10 px-3 py-1.5 text-xs text-status-ordering">Guest is paying online. Cash, UPI and edits are blocked until it finishes or expires (15 min).</p>}
            {b.newOrders > 0 && !b.onlinePending && <p className="mt-2 rounded-lg bg-ember-500/10 px-3 py-1.5 text-xs text-ember-200">{b.newOrders} new order{b.newOrders > 1 ? 's' : ''} since this bill. Update it before taking payment.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-ghost-dark !py-1.5 text-sm" onClick={() => setDialog({ type: 'receipt', bill: b })}><Receipt size={15} /> View / print</button>
              <button className="btn btn-primary !py-1.5 text-sm" disabled={b.onlinePending || b.newOrders > 0} onClick={() => setDialog({ type: 'cash', bill: b })}><Banknote size={15} /> Record cash</button>
              <button className="btn btn-primary !py-1.5 text-sm" disabled={b.onlinePending || b.newOrders > 0} onClick={() => setDialog({ type: 'upi', bill: b })}><QrCode size={15} /> Record UPI</button>
              {b.newOrders > 0 && <button className="btn btn-ghost-dark !py-1.5 text-sm" disabled={b.onlinePending} onClick={() => attempt(() => billing.generate(b.table_id), 'Bill updated')}><RefreshCw size={15} /> Update bill</button>}
              {canDiscount && <button className="btn btn-ghost-dark !py-1.5 text-sm" disabled={b.onlinePending} onClick={() => setDialog({ type: 'discount', bill: b })}><Percent size={15} /> Discount</button>}
              {canDiscount && <button className="btn btn-ghost-dark !py-1.5 text-sm text-status-bill" disabled={b.onlinePending} onClick={() => setDialog({ type: 'void', bill: b })}><Ban size={15} /> Void</button>}
            </div>
          </Card>
        ))}
      </Section>

      <Section title="Paid in the last 24 hours" count={billing.paid.length} empty="No payments yet today.">
        {billing.paid.map((b) => (
          <Card key={b.id}>
            <Head title={`Table ${b.table_number} · Bill #${b.bill_number}`} sub={`${formatRupees(b.total_amount)} · ${METHOD[b.method] ?? '—'} · ${ago(b.paid_at, now)}`} icon={<BadgeCheck size={18} className="text-status-available" />} />
            <button className="btn btn-ghost-dark mt-3 !py-1.5 text-sm" onClick={() => setDialog({ type: 'receipt', bill: b })}><Printer size={15} /> Receipt</button>
          </Card>
        ))}
      </Section>

      {dialog?.type === 'receipt' && <ReceiptModal bill={dialog.bill} restaurant={restaurant} onClose={close} />}
      {dialog?.type === 'cash' && <CashModal bill={dialog.bill} onClose={close} onConfirm={() => attempt(() => billing.recordCash(dialog.bill.id), `Table ${dialog.bill.table_number}: paid in cash`)} />}
      <ConfirmDialog
        open={dialog?.type === 'upi'} title="UPI payment received?" confirmLabel="UPI received"
        message={dialog?.type === 'upi' && `Check that ${formatRupees(dialog.bill.total_amount)} for Table ${dialog.bill.table_number} has arrived in the restaurant’s UPI app or bank. A screenshot on the guest’s phone is not proof. This closes the bill.`}
        onCancel={close} onConfirm={() => attempt(() => recordUpi(dialog.bill.id), `Table ${dialog.bill.table_number}: paid by UPI`)}
      />
      {dialog?.type === 'generate' && (
        <GenerateModal title={`Bill for Table ${dialog.table.number}`} subtotal={subtotalOf(dialog.orders)} canDiscount={canDiscount} confirmLabel="Generate bill"
          onConfirm={async (d) => { await billing.generate(dialog.table.id, d); toast.success(`Bill generated for Table ${dialog.table.number}`); close(); }} onClose={close} />
      )}
      {dialog?.type === 'discount' && (
        <GenerateModal title={`Discount · Table ${dialog.bill.table_number}`} subtotal={dialog.bill.subtotal} defaultDiscount={dialog.bill.discount} canDiscount confirmLabel="Apply"
          onConfirm={async (d) => { await billing.generate(dialog.bill.table_id, d); toast.success('Discount applied'); close(); }} onClose={close} />
      )}
      <ConfirmDialog
        open={dialog?.type === 'void'} title="Void this bill?" confirmLabel="Void bill"
        message={dialog?.bill && `Bill #${dialog.bill.bill_number} for Table ${dialog.bill.table_number} will be cancelled and its orders become billable again.`}
        onCancel={close} onConfirm={() => attempt(() => billing.voidBill(dialog.bill.id), 'Bill voided')}
      />
    </div>
  );
}

const Section = ({ title, count, empty, children }) => (
  <section className="mt-8">
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-coal-300">{title} <span className="rounded-full bg-coal-700 px-2 py-0.5 text-xs">{count}</span></h2>
    {count === 0 ? <p className="rounded-2xl border border-dashed border-coal-600 p-5 text-center text-sm text-coal-400">{empty}</p> : <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{children}</div>}
  </section>
);
const Card = ({ children }) => <article className="rounded-2xl border border-coal-500 bg-coal-700 p-4">{children}</article>;
const Head = ({ title, sub, flag, icon }) => (
  <div className="flex items-start justify-between gap-3">
    <div><p className="font-display text-lg font-bold text-cream">{title}</p><p className="text-xs text-coal-300">{sub}</p></div>
    {icon ?? (flag && <span className="rounded-full bg-status-bill/15 px-2.5 py-1 text-xs font-bold text-status-bill">Bill asked</span>)}
  </div>
);
