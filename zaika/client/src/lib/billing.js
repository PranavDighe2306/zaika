const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

async function post(path, body) {
  let res;
  try {
    res = await fetch(`${API}/api/payments/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Could not reach the payment server. Please try again or pay at the table.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Payment failed. Please try again.');
  return data;
}

export const paymentsConfigured = Boolean(API);

export async function onlinePaymentsAvailable() {
  if (!API) return { enabled: false, testMode: false };
  try { return await (await fetch(`${API}/api/payments/config`)).json(); } catch { return { enabled: false, testMode: false }; }
}

export const startPayment = (token, method) => post('start', { token, method });
export const verifyPayment = (r) => post('verify', { orderId: r.razorpay_order_id, paymentId: r.razorpay_payment_id, signature: r.razorpay_signature });
export const abandonPayment = (orderId) => post('abandon', { orderId }).catch(() => {});

let scriptPromise;
/** Loads Razorpay's checkout script once. It stays Razorpay's code, served by Razorpay; we never see card or UPI details. */
export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => { scriptPromise = null; reject(new Error('Could not load the payment window. Check your connection.')); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** Opens checkout. Resolves with Razorpay's response on success, or null if the guest closed it. */
export function openCheckout({ keyId, orderId, amount, restaurantName, description, method }) {
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: keyId, order_id: orderId, amount, currency: 'INR', name: restaurantName, description,
      theme: { color: '#CC5500' },
      method: { upi: method === 'upi', card: method === 'card', netbanking: false, wallet: false, emi: false, paylater: false },
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    });
    rz.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'The payment failed. You have not been charged, or it will be refunded.')));
    rz.open();
  });
}
