import crypto from 'node:crypto';

const API = 'https://api.razorpay.com/v1';

/** Constant-time comparison of two hex digests. Different lengths are simply "not equal". */
function safeEqualHex(a, b) {
  const hex = /^[0-9a-f]+$/i;
  // Both sides must be real hex of equal length; the signature comes from the network, so never trust its shape.
  if (typeof a !== 'string' || typeof b !== 'string' || !hex.test(a) || !hex.test(b) || a.length !== b.length || a.length % 2) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

/** Checkout return signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  return safeEqualHex(hmac(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). Needs the exact raw bytes. */
export function verifyWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  return safeEqualHex(hmac(webhookSecret, rawBody), signature);
}

/** Thin client for the few Razorpay calls we need. Injected into the payment service so tests can fake it. */
export function createRazorpayGateway({ keyId, keySecret, fetchImpl = fetch }) {
  const auth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  async function call(path, init = {}) {
    const res = await fetchImpl(`${API}${path}`, {
      ...init, headers: { Authorization: auth, 'Content-Type': 'application/json', ...init.headers },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(`Razorpay ${res.status}: ${body?.error?.description ?? 'request failed'}`); e.status = 502; throw e; }
    return body;
  }
  return {
    keyId,
    createOrder: ({ amountPaise, receipt, notes }) =>
      call('/orders', { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }) }),
    fetchPayment: (paymentId) => call(`/payments/${encodeURIComponent(paymentId)}`),
    capture: (paymentId, amountPaise) =>
      call(`/payments/${encodeURIComponent(paymentId)}/capture`, { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR' }) }),
  };
}
