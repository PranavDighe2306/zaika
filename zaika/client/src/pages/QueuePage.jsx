import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';

const SECTIONS = ['Family', 'Couple', 'General'];
const MINUTES_PER_GROUP = 10; // rough guide; change to suit the restaurant
const KEY = 'zaika-queue';
const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const store = (id) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* private mode */ } };

export default function QueuePage() {
  const [id, setId] = useState(stored);
  const [ticket, setTicket] = useState(null);
  const [note, setNote] = useState('');

  const forget = useCallback(() => { store(null); setId(null); setTicket(null); }, []);
  const check = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase.rpc('queue_status', { p_id: id });
    if (error) return;
    if (!data || data.status === 'left') forget(); else setTicket(data);
  }, [id, forget]);
  useEffect(() => { check(); const t = setInterval(check, 15000); return () => clearInterval(t); }, [check]);

  async function join(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const { data, error } = await supabase.rpc('join_queue', { p_section: f.section, p_name: f.name, p_guests: Number(f.guests) });
    if (error) return setNote(error.code === 'P0001' ? error.message : 'Could not join. Please try again.');
    setNote('');
    store(data);
    setId(data);
  }

  const input = 'mt-1 w-full rounded-xl border border-cream-line bg-white px-3 py-3 text-ink';
  return (
    <div className="theme-customer min-h-dvh px-5 py-8">
      <div className="card-light mx-auto max-w-md p-5 text-ink">
        <h1 className="font-display text-3xl font-bold">Waiting queue</h1>
        {ticket ? (
          <div className="mt-4 text-center" role="status">
            <p className="text-sm font-semibold">{ticket.section} section</p>
            <p className="font-display text-7xl font-bold text-ember-600">#{ticket.number}</p>
            {ticket.status === 'seated' ? <p className="text-xl font-bold">Your table is ready!</p> : (
              <>
                <p className="mt-2 text-lg">{ticket.ahead === 0 ? 'You are next.' : `${ticket.ahead} groups ahead of you.`}</p>
                <p>Estimated wait: about {(ticket.ahead + 1) * MINUTES_PER_GROUP} minutes</p>
              </>
            )}
            <button type="button" className="btn btn-ghost-light mt-4" onClick={async () => { await supabase.rpc('leave_queue', { p_id: id }); forget(); }}>
              {ticket.status === 'seated' ? 'Done' : 'Leave the queue'}
            </button>
          </div>
        ) : id ? <p className="mt-4">Checking your place…</p> : (
          <form onSubmit={join} className="mt-4 space-y-3 text-sm font-semibold">
            <label className="block">Section<select name="section" className={input}>{SECTIONS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="block">Name<input name="name" required maxLength={60} className={input} /></label>
            <label className="block">Guests<input name="guests" type="number" min="1" max="20" defaultValue="2" required className={input} /></label>
            <button className="btn btn-primary w-full !py-3">Get my number</button>
          </form>
        )}
        <p role="alert" className="mt-3">{note}</p>
        <Link to="/" className="btn btn-ghost-light mt-3">Back</Link>
      </div>
    </div>
  );
}
