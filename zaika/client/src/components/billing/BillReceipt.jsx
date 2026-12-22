import { createPortal } from 'react-dom';
import { formatRupees } from '../../lib/money.js';

const METHOD = { cash: 'Cash', card: 'Card', upi: 'UPI' };

/** The bill itself. Plain black on white so it reads the same on screen and on paper. */
export function BillReceipt({ restaurant, tableNumber, bill, lines, estimate = false }) {
  const when = new Date(bill.paid_at ?? bill.created_at ?? Date.now());
  return (
    <div className="mx-auto w-full max-w-sm bg-white p-5 font-mono text-[13px] leading-relaxed text-black">
      <div className="text-center">
        <p className="font-display text-xl font-bold tracking-tight">{restaurant.name}</p>
        {restaurant.city && <p className="text-xs">{restaurant.city}</p>}
        <p className="mt-2 text-xs">{estimate ? 'RUNNING TAB (not a final bill)' : `TAX INVOICE · Bill #${bill.bill_number}`}</p>
        <p className="text-xs">Table {tableNumber} · {when.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      </div>
      <hr className="my-3 border-dashed border-black/40" />
      <table className="w-full">
        <thead><tr className="text-left text-xs"><th className="font-normal">Item</th><th className="text-right font-normal">Qty</th><th className="text-right font-normal">Rate</th><th className="text-right font-normal">Amount</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={`${l.name}-${l.unit_price}`} className="align-top">
              <td className="pr-2">{l.name}</td><td className="text-right tabular-nums">{l.quantity}</td>
              <td className="text-right tabular-nums">{formatRupees(l.unit_price)}</td><td className="text-right tabular-nums">{formatRupees(l.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <hr className="my-3 border-dashed border-black/40" />
      <dl className="space-y-0.5">
        <Row k="Subtotal" v={formatRupees(bill.subtotal)} />
        {Number(bill.discount) > 0 && <Row k="Discount" v={`− ${formatRupees(bill.discount)}`} />}
        <Row k="CGST" v={formatRupees(bill.cgst)} />
        <Row k="SGST" v={formatRupees(bill.sgst)} />
        <div className="mt-1 flex justify-between border-t border-black/60 pt-1 text-base font-bold"><dt>Total</dt><dd className="tabular-nums">{formatRupees(bill.total_amount)}</dd></div>
      </dl>
      {bill.paid_at && <p className="mt-3 text-center text-xs font-bold">PAID{bill.method ? ` · ${METHOD[bill.method] ?? bill.method}` : ''}</p>}
      <p className="mt-3 text-center text-xs">Thank you for dining with us</p>
    </div>
  );
}
const Row = ({ k, v }) => <div className="flex justify-between"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;

/** Renders a copy that only exists when printing. Call window.print() after mounting it. */
export function PrintCopy({ children }) {
  return createPortal(<div className="print-only">{children}</div>, document.body);
}
