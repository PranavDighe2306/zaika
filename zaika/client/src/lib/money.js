/** Format paise as ₹ (no decimals when whole rupees). */
export function formatPaise(paise) {
  const whole = paise % 100 === 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(paise / 100);
}

export const rupeesToPaise = (rupees) => Math.round(Number(rupees) * 100);

/**
 * Preview totals in integer paise. The database recalculates everything when the order is
 * placed (this is only what the guest sees beforehand). Rates come from the restaurant row.
 */
export function calcTotals(lines, rates = { cgst: 0.025, sgst: 0.025 }) {
  const subtotal = lines.reduce((sum, l) => sum + rupeesToPaise(l.item.price) * l.qty, 0);
  const cgst = Math.round(subtotal * rates.cgst);
  const sgst = Math.round(subtotal * rates.sgst);
  return { subtotal, cgst, sgst, total: subtotal + cgst + sgst };
}
export const formatRupees = (rupees) => formatPaise(rupeesToPaise(rupees));
