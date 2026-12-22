import { supabaseAdmin } from '../services/supabaseAdmin.js';

/** Wrap async handlers so rejected promises reach the error handler. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Verifies the caller's Supabase access token, then loads their active staff record.
 * Roles always come from the database, never from anything the client sends.
 */
export function requireRole(...roles) {
  return wrap(async (req, res, next) => {
    if (!supabaseAdmin) return res.status(503).json({ error: 'The server is not connected to Supabase yet.' });

    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.status(401).json({ error: 'Sign in to continue.' });

    const { data: { user }, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Your session has expired. Sign in again.' });

    const { data: staff } = await supabaseAdmin.from('staff')
      .select('id, role, restaurant_id').eq('user_id', user.id).eq('is_active', true).limit(1).maybeSingle();
    if (!staff || !roles.includes(staff.role)) return res.status(403).json({ error: 'You do not have permission to do that.' });

    req.user = user;
    req.staff = staff;
    return next();
  });
}
