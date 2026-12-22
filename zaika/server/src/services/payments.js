import { verifyCheckoutSignature, verifyWebhookSignature } from './razorpay.js';

const METHODS = ['upi', 'card'];
const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;

const fail = (status, message) => Object.assign(new Error(message), { status, expose: true });
const toPaise = (rupees) => Math.round(Number(rupees) * 100);

/**
 * Card/UPI payment logic. A bill is only marked paid by the database function finalize_online_payment,
 * and this service only calls it after (1) the signature checks out and (2) Razorpay itself confirms the payment
 * is captured, for the right order, in the right amount. A browser saying "I paid" is never enough.
 *
 * `rpc(name, args)` calls a Supabase function with the service-role key; `gateway` talks to Razorpay.
 */
export function createPaymentService({ rpc, gateway, keySecret, webhookSecret, logger = console }) {
  async function finalize({ orderId, paymentId, amountPaise, method }) {
    if (!METHODS.includes(method)) throw fail(422, 'Only card and UPI payments are accepted.');
    try {
      return await rpc('finalize_online_payment', {
        p_provider_order_id: orderId, p_provider_payment_id: paymentId, p_amount: amountPaise / 100, p_method: method,
      });
    } catch (e) {
      logger.error('finalize_online_payment rejected', { orderId, paymentId, message: e.message });
      throw fail(409, 'We could not confirm this payment against the bill. If money was taken, please tell the staff.');
    }
  }

  return {
    /** Guest taps Pay: create (or reuse) a gateway order for exactly the bill's amount. */
    async start({ token, method }) {
      if (typeof token !== 'string' || token.length < 16 || token.length > 200) throw fail(400, 'Invalid table code.');
      if (!METHODS.includes(method)) throw fail(400, 'Choose card or UPI.');
      const bill = await rpc('get_payable_bill', { p_token: token });
      if (!bill) throw fail(404, 'There is no open bill for this table yet.');
      const amountPaise = toPaise(bill.total_amount);
      if (amountPaise < 100) throw fail(422, 'This bill is too small to pay online. Please pay at the table.');

      let orderId = bill.pending_provider_order_id;
      if (!orderId) {
        const created = await gateway.createOrder({ amountPaise, receipt: `bill-${bill.bill_number}`, notes: { bill_id: bill.bill_id } });
        orderId = created.id;
        await rpc('record_pending_payment', { p_bill_id: bill.bill_id, p_method: method, p_provider: 'razorpay', p_provider_order_id: orderId });
      }
      return { keyId: gateway.keyId, orderId, amount: amountPaise, currency: 'INR', billNumber: bill.bill_number };
    },

    /** Checkout finished in the browser: verify everything before touching the bill. */
    async verify({ orderId, paymentId, signature }) {
      if (!ORDER_ID.test(orderId ?? '') || !PAYMENT_ID.test(paymentId ?? '') || typeof signature !== 'string') throw fail(400, 'Invalid payment details.');
      if (!verifyCheckoutSignature({ orderId, paymentId, signature, keySecret })) throw fail(400, 'Payment signature could not be verified.');

      let payment = await gateway.fetchPayment(paymentId);
      if (payment.order_id !== orderId) throw fail(400, 'Payment does not belong to this order.');
      if (payment.status === 'authorized') payment = await gateway.capture(paymentId, payment.amount);
      if (payment.status !== 'captured') throw fail(402, 'The payment was not completed.');
      return finalize({ orderId, paymentId, amountPaise: payment.amount, method: payment.method });
    },

    /** The guest closed checkout or the payment failed. Only ever marks a pending attempt as failed. */
    async abandon({ orderId }) {
      if (!ORDER_ID.test(orderId ?? '')) throw fail(400, 'Invalid payment details.');
      await rpc('mark_payment_failed', { p_provider_order_id: orderId });
      return { ok: true };
    },

    /** Razorpay -> us, so a payment still counts if the guest's phone dies right after paying. */
    async webhook({ rawBody, signature }) {
      if (!verifyWebhookSignature({ rawBody, signature, webhookSecret })) throw fail(400, 'Bad signature.');
      let event;
      try { event = JSON.parse(rawBody); } catch { throw fail(400, 'Bad payload.'); }
      if (!['payment.captured', 'order.paid'].includes(event.event)) return { ignored: true };
      const p = event.payload?.payment?.entity;
      if (!p || p.status !== 'captured' || !ORDER_ID.test(p.order_id ?? '') || !PAYMENT_ID.test(p.id ?? '')) return { ignored: true };
      return finalize({ orderId: p.order_id, paymentId: p.id, amountPaise: p.amount, method: p.method });
    },
  };
}
