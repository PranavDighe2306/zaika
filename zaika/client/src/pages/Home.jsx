import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BRAND } from '../config/brand.js';
import { supabase } from '../lib/supabaseClient.js';
import { formatRupees } from '../lib/money.js';
import './home.css';

/** The live menu, readable by anyone. Only what is really in the database is shown. */
function useLiveMenu() {
  const [menu, setMenu] = useState({ categories: [], items: [] });
  useEffect(() => {
    if (!supabase) return;
    Promise.all([
      supabase.from('menu_categories').select('id, name, sort_order').order('sort_order'),
      supabase.from('menu_items').select('id, category_id, name, description, price, image_url, is_veg, is_available, is_special, sort_order').order('sort_order'),
    ]).then(([c, i]) => {
      if (!c.error && !i.error) setMenu({ categories: c.data ?? [], items: (i.data ?? []).filter((x) => x.is_available) });
    }, () => {});
  }, []);
  return menu;
}

function Dish({ item, photo }) {
  return (
    <article>
      {photo && item.image_url && <figure><img src={item.image_url} alt={item.name} loading="lazy" /></figure>}
      <div className="dish">
        <h3>{item.name}<span className={item.is_veg ? 'veg' : 'veg non'}>{item.is_veg ? 'Veg' : 'Non-veg'}</span></h3>
        <span className="price">{formatRupees(Number(item.price))}</span>
        {item.description && <p>{item.description}</p>}
      </div>
    </article>
  );
}

function Reservation() {
  function send(e) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const text = `Table request: ${f.guests} guests on ${f.date} at ${f.time}. Name: ${f.name}, phone: ${f.phone}.`;
    window.open(`https://wa.me/${BRAND.whatsapp}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  }
  const now = new Date();
  const today = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return (
    <section id="reserve" className="dark split reveal">
      <div>
        <h2>Reserve a <em>table</em></h2>
        <p>{BRAND.whatsapp ? 'Your request opens in WhatsApp. It is confirmed only when we reply.' : 'Preview only: online reservations are not set up, so nothing is sent.'}</p>
      </div>
      <form onSubmit={send}>
        <label>Date<input name="date" type="date" min={today} required /></label>
        <label>Time<input name="time" type="time" required /></label>
        <label>Guests<input name="guests" type="number" min="1" max="20" defaultValue="2" required /></label>
        <label>Name<input name="name" autoComplete="name" required /></label>
        <label>Phone<input name="phone" type="tel" autoComplete="tel" required /></label>
        <button className="cta" disabled={!BRAND.whatsapp}>Request table</button>
      </form>
    </section>
  );
}

/** Public front page. Guests order from their table’s QR code; staff sign in from the footer. */
export default function Home() {
  const { categories, items } = useLiveMenu();
  const [chosen, setChosen] = useState(null);
  const [open, setOpen] = useState(false);
  const shown = categories.filter((c) => items.some((i) => i.category_id === c.id));
  const current = chosen ?? shown[0]?.id;
  const signature = [...items].sort((a, b) => Number(b.is_special) - Number(a.is_special)).slice(0, 4);
  const hasContact = BRAND.address || BRAND.phone || BRAND.hours;
  const links = [['top', 'Home'], ['story', 'Our Story'], ['menu', 'Menu'], BRAND.gallery.length && ['gallery', 'Gallery'], ['reserve', 'Reservations'], hasContact && ['contact', 'Contact']].filter(Boolean);
  const map = `https://www.google.com/maps?q=${encodeURIComponent(BRAND.address)}`;

  useEffect(() => {
    const els = document.querySelectorAll('.zk .reveal:not(.in)');
    if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return undefined; }
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); }
    }), { threshold: 0.08 });
    els.forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [items.length]);

  return (
    <div className="zk" id="top">
      <nav aria-label="Main">
        <a href="#top" className="mark">{BRAND.logo ? <img src={BRAND.logo} alt={BRAND.name} style={{ height: 40, width: 'auto' }} /> : BRAND.name}</a>
        <button type="button" className="burger" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Menu'}</button>
        <div className={open ? 'links open' : 'links'}>{links.map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => setOpen(false)}>{label}</a>)}</div>
        <a href="#reserve" className="cta">Reserve</a>
      </nav>

      <header style={BRAND.heroPhoto ? { '--photo': `url("${BRAND.heroPhoto}")` } : undefined}>
        <h1>{BRAND.name}</h1>
        <p>{BRAND.tagline}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem' }}>
          <a href="#menu" className="cta">Explore Menu</a>
          <a href="#reserve" className="cta ghost">Reserve a Table</a>
        </div>
        <small>Scroll to discover ↓</small>
      </header>

      <section id="story" className="split reveal">
        <h2>Unhurried meals, <em>easy ordering</em></h2>
        <div>
          <p>{BRAND.story}</p>
          {BRAND.storyPhoto && <figure style={{ margin: '2rem 0' }}><img src={BRAND.storyPhoto} alt={`Inside ${BRAND.name}`} loading="lazy" /></figure>}
          <p><a href="#menu">See what we serve →</a></p>
        </div>
      </section>

      {signature.length > 0 && (
        <section className="reveal">
          <h2>From our <em>kitchen</em></h2>
          <div className="signature">{signature.map((i) => <Dish key={i.id} item={i} photo />)}</div>
        </section>
      )}

      <section id="menu" className="split reveal">
        <h2>The <em>menu</em></h2>
        <div style={{ minWidth: 0 }}>
          <div className="tabs" role="group" aria-label="Menu categories">
            {shown.map((c) => <button type="button" key={c.id} aria-pressed={c.id === current} onClick={() => setChosen(c.id)}>{c.name}</button>)}
          </div>
          {shown.length === 0 && <p>The menu is not available right now.</p>}
          <div className="list" key={current}>{items.filter((i) => i.category_id === current).map((i) => <Dish key={i.id} item={i} />)}</div>
        </div>
      </section>

      {BRAND.gallery.length > 0 && (
        <section id="gallery" className="reveal">
          <h2 style={{ marginBottom: '2rem' }}>Around the <em>table</em></h2>
          <div className="gallery">{BRAND.gallery.map((g) => <figure key={g.src}><img src={g.src} alt={g.alt} loading="lazy" /></figure>)}</div>
        </section>
      )}

      <section className="split reveal">
        <h2>At your <em>table</em></h2>
        <div>
          {[['Order from your seat', 'Scan the code and send your order to the kitchen.'], ['Follow your food', 'See each order move from accepted to served.'], ['Call with a tap', 'Ask for a waiter, water, napkins or the bill.']].map(([t, d]) => (
            <div className="dish" key={t}><h3>{t}</h3><p>{d}</p></div>
          ))}
        </div>
      </section>

      <Reservation />

      {hasContact && (
        <section id="contact" className="split reveal">
          <div>
            <h2>Find <em>us</em></h2>
            <p>{BRAND.address}</p>
            <p>{BRAND.hours}</p>
            {BRAND.phone && <p><a href={`tel:${BRAND.phone}`}>{BRAND.phone}</a></p>}
            {BRAND.address && <a className="cta" href={map} target="_blank" rel="noreferrer">Get directions</a>}
          </div>
          {BRAND.address && <iframe title="Map" src={`${map}&output=embed`} loading="lazy" style={{ width: '100%', height: 360, border: 0 }} />}
        </section>
      )}

      <footer>
        <span className="mark">{BRAND.name}</span>
        <span>{links.map(([id, label]) => <a key={id} href={`#${id}`} style={{ marginRight: '1rem' }}>{label}</a>)}</span>
        {BRAND.socials.map((s) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.label}</a>)}
        <Link to="/login">Staff sign in</Link>
        <span>© {new Date().getFullYear()} {BRAND.name}</span>
      </footer>
    </div>
  );
}
