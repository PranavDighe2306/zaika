import { useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient.js';

export default function BookPage() {
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    const { error } = await supabase.rpc('request_booking', { p_name: f.name, p_phone: f.phone, p_visit_at: new Date(f.when).toISOString(), p_guests: Number(f.guests) });
    setBusy(false);
    if (error) setNote(error.code === 'P0001' ? error.message : 'Could not send. Check your details and try again.');
    else { setSent(true); setNote('Request received. The restaurant will call you to confirm.'); }
  }

  const input = 'mt-1 w-full rounded-xl border border-cream-line bg-white px-3 py-3 text-ink';
  return (
    <div className="theme-customer min-h-dvh px-5 py-8">
      <div className="card-light mx-auto max-w-md p-5">
        <h1 className="font-display text-3xl font-bold text-ink">Book a table</h1>
        {!sent && (
          <form onSubmit={send} className="mt-4 space-y-3 text-sm font-semibold text-ink">
            <label className="block">Name<input name="name" required maxLength={80} autoComplete="name" className={input} /></label>
            <label className="block">Phone<input name="phone" type="tel" required pattern="\+?[0-9 ]{7,15}" autoComplete="tel" className={input} /></label>
            <label className="block">Date and time<input name="when" type="datetime-local" required className={input} /></label>
            <label className="block">Guests<input name="guests" type="number" min="1" max="20" defaultValue="2" required className={input} /></label>
            <button className="btn btn-primary w-full !py-3" disabled={busy}>{busy ? 'Sending…' : 'Request table'}</button>
          </form>
        )}
        <p role="status" className="mt-3 text-ink">{note}</p>
        <Link to="/" className="btn btn-ghost-light mt-3">Back</Link>
      </div>
    </div>
  );
}
