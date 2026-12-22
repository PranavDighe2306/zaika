import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, isSupabaseConfigured } from './config/env.js';
import staffRouter from './routes/staff.js';
import paymentsRouter from './routes/payments.js';

const app = express();
// Behind a host's reverse proxy (Render, Railway, ...) set TRUST_PROXY=1 so req.ip is the real client, not the proxy (rate limits key on it).
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

app.use(helmet());
app.use(cors({ origin: env.clientOrigin }));
// The Razorpay webhook signature covers the raw bytes, so this route must see the body before express.json().
app.use('/api/payments/webhook', express.raw({ type: '*/*', limit: '100kb' }));
app.use(express.json({ limit: '10kb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'zaika-server', supabaseConfigured: isSupabaseConfigured });
});

app.use('/api/staff', staffRouter);
app.use('/api/payments', paymentsRouter);

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Central error handler: never leak stack traces to clients.
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Invalid request.' });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong' });
});

app.listen(env.port, () => console.log(`Zaika server on http://localhost:${env.port}`));
