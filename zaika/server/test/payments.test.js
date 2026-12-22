import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createPaymentService } from '../src/services/payments.js';
import { verifyCheckoutSignature, verifyWebhookSignature } from '../src/services/razorpay.js';

const KEY = 'test_key_secret', HOOK = 'test_hook_secret';
const sign = (o, p) => crypto.createHmac('sha256', KEY).update(`${o}|${p}`).digest('hex');
const ORDER = 'order_Abc123Def456', PAY = 'pay_Xyz789Uvw012';
const quiet = { error() {} };

function setup({ bill = { bill_id: 'b1', bill_number: 7, total_amount: 414.76, pending_provider_order_id: null }, payment = {}, rpcFail } = {}) {
  const calls = { rpc: [], gateway: [] };
  const rpc = async (name, args) => {
    calls.rpc.push([name, args]);
    if (rpcFail && name === rpcFail) throw new Error('db said no');
    if (name === 'get_payable_bill') return bill;
    if (name === 'finalize_online_payment') return { bill_id: 'b1', status: 'paid' };
    return null;
  };
  const gateway = {
    keyId: 'rzp_test_abc',
    createOrder: async (a) => { calls.gateway.push(['createOrder', a]); return { id: ORDER }; },
    fetchPayment: async () => ({ id: PAY, order_id: ORDER, status: 'captured', amount: 41476, method: 'upi', ...payment }),
    capture: async (id, amt) => { calls.gateway.push(['capture', id, amt]); return { id, order_id: ORDER, status: 'captured', amount: amt, method: 'upi' }; },
  };
  return { svc: createPaymentService({ rpc, gateway, keySecret: KEY, webhookSecret: HOOK, logger: quiet }), calls };
}
const finalized = (calls) => calls.rpc.filter(([n]) => n === 'finalize_online_payment');

test('signature: accepts the right one, rejects tampering, wrong length, junk', () => {
  const good = sign(ORDER, PAY);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAY, signature: good, keySecret: KEY }), true);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: 'pay_Other000000', signature: good, keySecret: KEY }), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAY, signature: good.slice(0, -2), keySecret: KEY }), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAY, signature: 'zz'.repeat(32), keySecret: KEY }), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAY, signature: good, keySecret: 'other' }), false);
  assert.equal(verifyCheckoutSignature({ orderId: ORDER, paymentId: PAY, signature: undefined, keySecret: KEY }), false);
});

test('start: charges exactly the bill total from the database, never a client amount', async () => {
  const { svc, calls } = setup();
  const r = await svc.start({ token: 'x'.repeat(40), method: 'upi', amount: 1 });
  assert.equal(r.amount, 41476);
  assert.deepEqual(calls.gateway[0], ['createOrder', { amountPaise: 41476, receipt: 'bill-7', notes: { bill_id: 'b1' } }]);
  assert.equal(calls.rpc.at(-1)[0], 'record_pending_payment');
});

test('start: reuses a fresh pending order instead of creating another', async () => {
  const { svc, calls } = setup({ bill: { bill_id: 'b1', bill_number: 7, total_amount: 100, pending_provider_order_id: 'order_Existing123' } });
  const r = await svc.start({ token: 'x'.repeat(40), method: 'card' });
  assert.equal(r.orderId, 'order_Existing123');
  assert.equal(calls.gateway.length, 0);
});

test('start: rejects cash/other methods, bad tokens, no open bill', async () => {
  const { svc } = setup();
  await assert.rejects(svc.start({ token: 'x'.repeat(40), method: 'cash' }), { status: 400 });
  await assert.rejects(svc.start({ token: 'short', method: 'upi' }), { status: 400 });
  const none = setup({ bill: null });
  await assert.rejects(none.svc.start({ token: 'x'.repeat(40), method: 'upi' }), { status: 404 });
});

test('verify: good signature + captured payment settles the bill with the gateway-reported amount', async () => {
  const { svc, calls } = setup();
  await svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) });
  assert.deepEqual(finalized(calls)[0][1], { p_provider_order_id: ORDER, p_provider_payment_id: PAY, p_amount: 414.76, p_method: 'upi' });
});

test('verify: bad signature never reaches the gateway or the database', async () => {
  const { svc, calls } = setup();
  await assert.rejects(svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, 'pay_Forged000000') }), { status: 400 });
  assert.equal(finalized(calls).length, 0);
});

test('verify: a payment for a different order is rejected', async () => {
  const { svc, calls } = setup({ payment: { order_id: 'order_SomethingElse1' } });
  await assert.rejects(svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) }), { status: 400 });
  assert.equal(finalized(calls).length, 0);
});

test('verify: failed / created payments are not accepted', async () => {
  for (const status of ['failed', 'created', 'refunded']) {
    const { svc, calls } = setup({ payment: { status } });
    await assert.rejects(svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) }), { status: 402 });
    assert.equal(finalized(calls).length, 0);
  }
});

test('verify: authorized payments are captured first, then settled', async () => {
  const { svc, calls } = setup({ payment: { status: 'authorized' } });
  await svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) });
  assert.deepEqual(calls.gateway[0], ['capture', PAY, 41476]);
  assert.equal(finalized(calls).length, 1);
});

test('verify: netbanking/wallet are refused (only card and UPI)', async () => {
  const { svc, calls } = setup({ payment: { method: 'netbanking' } });
  await assert.rejects(svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) }), { status: 422 });
  assert.equal(finalized(calls).length, 0);
});

test('verify: when the database refuses (wrong amount etc.) the guest gets a safe 409', async () => {
  const { svc } = setup({ rpcFail: 'finalize_online_payment' });
  await assert.rejects(svc.verify({ orderId: ORDER, paymentId: PAY, signature: sign(ORDER, PAY) }), (e) => e.status === 409 && !/db said no/.test(e.message));
});

test('verify: malformed ids are rejected before any signature work', async () => {
  const { svc } = setup();
  await assert.rejects(svc.verify({ orderId: "order_x'; drop", paymentId: PAY, signature: 'a' }), { status: 400 });
});

const hook = (event) => { const rawBody = JSON.stringify(event); return { rawBody, signature: crypto.createHmac('sha256', HOOK).update(rawBody).digest('hex') }; };
const captured = { event: 'payment.captured', payload: { payment: { entity: { id: PAY, order_id: ORDER, status: 'captured', amount: 41476, method: 'card' } } } };

test('webhook: valid signed capture settles the bill', async () => {
  const { svc, calls } = setup();
  await svc.webhook(hook(captured));
  assert.equal(finalized(calls)[0][1].p_method, 'card');
});

test('webhook: wrong signature or altered body is rejected', async () => {
  const { svc, calls } = setup();
  const h = hook(captured);
  await assert.rejects(svc.webhook({ ...h, signature: 'a'.repeat(64) }), { status: 400 });
  await assert.rejects(svc.webhook({ rawBody: h.rawBody.replace('41476', '1'), signature: h.signature }), { status: 400 });
  await assert.rejects(svc.webhook({ rawBody: h.rawBody, signature: undefined }), { status: 400 });
  assert.equal(finalized(calls).length, 0);
});

test('webhook: unrelated events and non-captured payments are ignored', async () => {
  const { svc, calls } = setup();
  assert.deepEqual(await svc.webhook(hook({ event: 'payment.failed', payload: {} })), { ignored: true });
  assert.deepEqual(await svc.webhook(hook({ ...captured, payload: { payment: { entity: { ...captured.payload.payment.entity, status: 'authorized' } } } })), { ignored: true });
  assert.equal(finalized(calls).length, 0);
});

test('webhook signature helper needs the exact raw bytes', () => {
  const raw = '{"a":1}';
  const sig = crypto.createHmac('sha256', HOOK).update(raw).digest('hex');
  assert.equal(verifyWebhookSignature({ rawBody: raw, signature: sig, webhookSecret: HOOK }), true);
  assert.equal(verifyWebhookSignature({ rawBody: '{"a": 1}', signature: sig, webhookSecret: HOOK }), false);
});
