import { Router } from 'express';
import { env, isRazorpayConfigured, isSupabaseConfigured } from '../config/env.js';
import { supabaseAdmin } from '../services/supabaseAdmin.js';
import { createRazorpayGateway } from '../services/razorpay.js';
import { createPaymentService } from '../services/payments.js';
import { wrap } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';

const router = Router();
const isTestKey = env.razorpayKeyId.startsWith('rzp_test_');

/** Built lazily so the server still boots (and staff features work) without payment keys. */
let service = null;
function getService() {
  if (!isSupabaseConfigured || !isRazorpayConfigured) return { error: 'Online payments are not set up yet. Please pay at the table.' };
  if (!isTestKey && !env.allowLivePayments) return { error: 'Live payment keys are blocked. Use Razorpay test keys, or set ALLOW_LIVE_PAYMENTS=true on purpose.' };
  service ??= createPaymentService({
    rpc: async (name, args) => { const { data, error } = await supabaseAdmin.rpc(name, args); if (error) throw new Error(error.message); return data; },
    gateway: createRazorpayGateway({ keyId: env.razorpayKeyId, keySecret: env.razorpayKeySecret }),
    keySecret: env.razorpayKeySecret, webhookSecret: env.razorpayWebhookSecret,
  });
  return { service };
}

const guard = (handler) => wrap(async (req, res) => {
  const { service: s, error } = getService();
  if (error) return res.status(503).json({ error });
  try { return res.json(await handler(s, req)); }
  catch (e) {
    if (e.expose) return res.status(e.status).json({ error: e.message });
    throw e;
  }
});

const limit = rateLimit({ windowMs: 60_000, max: 20 });

router.get('/config', (_req, res) => res.json({ enabled: Boolean(getService().service), testMode: isTestKey }));
router.post('/start', limit, guard((s, req) => s.start({ token: req.body?.token, method: req.body?.method })));
router.post('/verify', limit, guard((s, req) => s.verify({ orderId: req.body?.orderId, paymentId: req.body?.paymentId, signature: req.body?.signature })));
router.post('/abandon', limit, guard((s, req) => s.abandon({ orderId: req.body?.orderId })));

// Mounted with express.raw() in index.js: the signature is over the exact bytes Razorpay sent.
router.post('/webhook', guard((s, req) => s.webhook({ rawBody: req.body?.toString('utf8') ?? '', signature: req.headers['x-razorpay-signature'] })));

export default router;
