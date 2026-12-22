import { Router } from 'express';
import { supabaseAdmin } from '../services/supabaseAdmin.js';
import { requireRole, wrap } from '../middleware/auth.js';

const ROLES = ['admin', 'manager', 'waiter', 'kitchen'];
const STATIONS = ['tandoor', 'curry', 'drinks', 'desserts'];
const router = Router();

function validate(b) {
  const full_name = typeof b.full_name === 'string' ? b.full_name.trim() : '';
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!full_name || full_name.length > 120) return { error: 'Enter a name up to 120 characters.' };
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return { error: 'Enter a valid email address.' };
  if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 72) return { error: 'Password must be 8 to 72 characters.' };
  if (!ROLES.includes(b.role)) return { error: 'Choose a valid role.' };
  const station = b.station ?? null;
  if (station !== null && (b.role !== 'kitchen' || !STATIONS.includes(station))) return { error: 'Only kitchen staff can have a station.' };
  return { value: { full_name, email, password: b.password, role: b.role, station } };
}

// Admin-only: creates the login and links it to the admin's own restaurant.
router.post('/', requireRole('admin'), wrap(async (req, res) => {
  const { value, error } = validate(req.body ?? {});
  if (error) return res.status(400).json({ error });

  const created = await supabaseAdmin.auth.admin.createUser({
    email: value.email, password: value.password, email_confirm: true, user_metadata: { full_name: value.full_name },
  });
  if (created.error) {
    if (created.error.code === 'email_exists' || created.error.status === 422) return res.status(409).json({ error: 'That email already has an account.' });
    throw created.error;
  }

  const userId = created.data.user.id;
  const { data, error: insertError } = await supabaseAdmin.from('staff')
    .insert({ user_id: userId, restaurant_id: req.staff.restaurant_id, role: value.role, station: value.station })
    .select('id').single();
  if (insertError) {
    await supabaseAdmin.auth.admin.deleteUser(userId);   // do not leave a login with no access record
    throw insertError;
  }
  return res.status(201).json({ id: data.id });
}));

export default router;
