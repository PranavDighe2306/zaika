/** Tiny in-memory limiter per IP. Enough to stop a loop hammering the payment endpoints; use a shared store if you run several servers. */
export function rateLimit({ windowMs, max }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now();
    const entry = hits.get(req.ip);
    if (!entry || entry.reset <= now) { hits.set(req.ip, { count: 1, reset: now + windowMs }); return next(); }
    entry.count += 1;
    if (entry.count > max) return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    return next();
  };
}
