import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

/** Bookings to confirm, and a quick sold-out switch for every dish. */
export default function StaffExtrasPage() {
  const { membership } = useAuth();
  const toast = useToast();
  const rid = membership.restaurant_id;
  const [bookings, setBookings] = useState([]);
  const [dishes, setDishes] = useState([]);
  const [queue, setQueue] = useState([]);

  const load = useCallback(async () => {
    const q = await supabase.from('queue').select('id, section, number, name, guests').eq('restaurant_id', rid).eq('status', 'waiting')
      .gte('created_at', new Date(Date.now() - 3 * 3600e3).toISOString()).order('created_at');
    if (q.data) setQueue(q.data);
    const [b, d] = await Promise.all([
      supabase.from('bookings').select('id, name, phone, visit_at, guests, status').eq('restaurant_id', rid)
        .neq('status', 'cancelled').gte('visit_at', new Date(Date.now() - 3 * 3600e3).toISOString()).order('visit_at'),
      supabase.from('menu_items').select('id, name, is_available').eq('restaurant_id', rid).order('name'),
    ]);
    if (b.error || d.error) toast.error('Could not load. Check your connection.');
    if (b.data) setBookings(b.data);
    if (d.data) setDishes(d.data);
  }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Checked every 30 seconds so new bookings appear without refreshing.
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const run = async (request) => {
    const { error } = await request;
    if (error) toast.error('Could not save that.');
    load();
  };
  const mark = (id, status) => run(supabase.from('bookings').update({ status }).eq('id', id));

  return (
    <div>
      <h1 className="font-display text-3xl font-bold text-cream">Waiting queue</h1>
      {queue.length === 0 && <p className="mt-2 text-coal-300">Nobody is waiting.</p>}
      <ul className="mt-3 space-y-2">
        {queue.map((q) => (
          <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-coal-600 bg-coal-800 p-4 text-cream">
            <span className="font-semibold">{q.section} #{q.number} · {q.name} · {q.guests} guests</span>
            <span className="flex gap-2">
              <button className="btn btn-primary !py-1.5" onClick={() => run(supabase.from('queue').update({ status: 'seated' }).eq('id', q.id))}>Seat</button>
              <button className="btn btn-ghost-dark !py-1.5" onClick={() => run(supabase.from('queue').update({ status: 'left' }).eq('id', q.id))}>Remove</button>
            </span>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 font-display text-2xl font-bold text-cream">Bookings</h2>
      {bookings.length === 0 && <p className="mt-2 text-coal-300">No upcoming bookings.</p>}
      <ul className="mt-3 space-y-2">
        {bookings.map((b) => (
          <li key={b.id} className="rounded-2xl border border-coal-600 bg-coal-800 p-4 text-cream">
            <p className="font-semibold">{b.name} · {b.guests} guests · {b.status}</p>
            <p className="text-sm text-coal-300">{new Date(b.visit_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · <a href={`tel:${b.phone}`} className="underline">{b.phone}</a></p>
            <div className="mt-2 flex gap-2">
              {b.status === 'pending' && <button className="btn btn-primary !py-1.5" onClick={() => mark(b.id, 'confirmed')}>Confirm</button>}
              <button className="btn btn-ghost-dark !py-1.5" onClick={() => mark(b.id, 'cancelled')}>Cancel</button>
            </div>
          </li>
        ))}
      </ul>
      <h2 className="mt-8 font-display text-2xl font-bold text-cream">Sold out</h2>
      <ul className="mt-3 divide-y divide-coal-600">
        {dishes.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-cream">
            <span className={d.is_available ? '' : 'text-coal-400 line-through'}>{d.name}</span>
            <button className={d.is_available ? 'btn btn-ghost-dark !py-1.5' : 'btn btn-primary !py-1.5'}
              onClick={() => run(supabase.rpc('set_dish_available', { p_item_id: d.id, p_available: !d.is_available }))}>
              {d.is_available ? 'Mark sold out' : 'Back in stock'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
