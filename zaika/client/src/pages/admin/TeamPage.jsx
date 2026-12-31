import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, UserCheck, UserX } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { ROLE_LABEL } from '../../config/roles.js';
import Modal from '../../components/ui/Modal.jsx';

const API = import.meta.env.VITE_API_URL ?? '';
const STATIONS = ['tandoor', 'curry', 'drinks', 'desserts'];

function AddMemberForm({ onDone, onClose }) {
  const { session } = useAuth();
  const toast = useToast();
  const [v, setV] = useState({ full_name: '', email: '', password: '', role: 'waiter', station: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!v.full_name.trim()) found.full_name = 'Enter their name.';
    if (!/^\S+@\S+\.\S+$/.test(v.email.trim())) found.email = 'Enter a valid email address.';
    if (v.password.length < 8) found.password = 'Use at least 8 characters.';
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      const res = await fetch(`${API}/api/staff`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ ...v, email: v.email.trim(), full_name: v.full_name.trim(), station: v.role === 'kitchen' ? v.station || null : null }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Could not add this person.');
      toast.success(`${v.full_name.trim()} added as ${ROLE_LABEL[v.role].toLowerCase()}`);
      onDone();
    } catch (err) {
      toast.error(err instanceof TypeError ? 'Could not reach the server. Is it running?' : err.message);
    } finally { setSaving(false); }
  };

  const field = (id, label, input, error) => (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-coal-200">{label}</label>
      {input}
      {error && <p className="mt-1 text-xs text-status-bill" role="alert">{error}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {field('m-name', 'Full name', <input id="m-name" data-autofocus className="input-dark" value={v.full_name} onChange={set('full_name')} />, errors.full_name)}
      {field('m-email', 'Email', <input id="m-email" type="email" className="input-dark" value={v.email} onChange={set('email')} />, errors.email)}
      {field('m-pass', 'Temporary password', <input id="m-pass" type="password" autoComplete="new-password" className="input-dark" value={v.password} onChange={set('password')} />, errors.password)}
      {field('m-role', 'Role',
        <select id="m-role" className="input-dark" value={v.role} onChange={set('role')}>
          {Object.entries(ROLE_LABEL).filter(([k]) => k !== 'kitchen').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>)}
      {v.role === 'kitchen' && field('m-station', 'Station',
        <select id="m-station" className="input-dark" value={v.station} onChange={set('station')}>
          <option value="">All stations</option>
          {STATIONS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>)}
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" className="btn btn-ghost-dark" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Adding…' : 'Add team member'}</button>
      </div>
    </form>
  );
}

export default function TeamPage() {
  const { membership } = useAuth();
  const toast = useToast();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('staff')
      .select('id, user_id, role, station, is_active, profiles(full_name)')
      .eq('restaurant_id', membership.restaurant_id).order('created_at');
    if (err) setError('Could not load your team. Check your connection and try again.');
    else { setMembers(data); setError(null); }
    setLoading(false);
  }, [membership.restaurant_id]);

  useEffect(() => { load(); }, [load]);

  const toggle = async (m) => {
    const { error: err } = await supabase.from('staff').update({ is_active: !m.is_active }).eq('id', m.id);
    if (err) return toast.error(err.message.includes('at least one active admin') ? 'Keep at least one active admin.' : 'Could not update this person.');
    // Free their tables, so calls from those tables alert everyone instead of nobody.
    if (m.is_active) {
      const { error: tableErr } = await supabase.from('restaurant_tables').update({ assigned_staff_id: null }).eq('assigned_staff_id', m.id);
      if (tableErr) toast.error('Deactivated, but their tables are still assigned. Reassign them on Floor & tables.');
    }
    toast.success(`${m.profiles?.full_name ?? 'Team member'} ${m.is_active ? 'deactivated' : 'reactivated'}`);
    load();
  };

  const remove = async () => {
    const m = removing;
    setRemoving(null);
    const { data, error: err } = await supabase.from('staff').delete().eq('id', m.id).select('id');
    if (err || !data?.length) return toast.error('Could not remove this person.');
    toast.success(`${m.profiles?.full_name ?? 'Team member'} removed`);
    load();
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Team</h1>
          <p className="mt-1 text-sm text-coal-300">Each person signs in with their own account and sees only what their role allows.</p>
        </div>
        <button className="btn btn-primary-glow" onClick={() => setAdding(true)}><Plus size={16} /> Add team member</button>
      </div>

      {loading ? <div className="mt-10 grid place-items-center"><Loader2 className="animate-spin text-ember-400" aria-label="Loading team" /></div>
        : error ? <p className="mt-8 text-status-bill">{error}</p>
        : (
          <ul className="mt-6 divide-y divide-coal-600 overflow-hidden rounded-2xl border border-coal-600 bg-coal-800">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="min-w-0">
                  <p className={`truncate font-semibold ${m.is_active ? 'text-cream' : 'text-coal-400 line-through'}`}>{m.profiles?.full_name ?? 'Unnamed'}</p>
                  <p className="text-xs text-coal-300">{ROLE_LABEL[m.role]}{m.station ? ` · ${m.station}` : m.role === 'kitchen' ? ' · all stations' : ''}</p>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-ghost-dark !px-3 !py-2" onClick={() => toggle(m)}>
                    {m.is_active ? <><UserX size={15} /> Deactivate</> : <><UserCheck size={15} /> Reactivate</>}
                  </button>
                  {!m.is_active && <button className="btn btn-ghost-dark !px-3 !py-2 text-status-bill" onClick={() => setRemoving(m)}>Remove</button>}
                </div>
              </li>
            ))}
          </ul>
        )}

      <ConfirmDialog open={Boolean(removing)} title="Remove this person?" confirmLabel="Remove"
        message={removing && `${removing.profiles?.full_name ?? 'This person'} will leave your team list and lose access. You cannot undo this here.`}
        onCancel={() => setRemoving(null)} onConfirm={remove} />
      <Modal open={adding} onClose={() => setAdding(false)} title="Add team member">
        <AddMemberForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />
      </Modal>
    </div>
  );
}
