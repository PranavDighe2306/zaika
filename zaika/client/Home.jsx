import { Link } from 'react-router-dom';
import { QrCode, UtensilsCrossed, BellRing, ChefHat } from 'lucide-react';

const steps = [
  { icon: QrCode, title: 'Scan', note: 'Point your camera at the QR code on your table.' },
  { icon: UtensilsCrossed, title: 'Order', note: 'Pick your dishes. They go straight to the kitchen.' },
  { icon: BellRing, title: 'Relax', note: 'Follow your food, call a waiter or play a game.' },
];

/** Public front page. Guests order from their table’s QR code; staff sign in from here. */
export default function Home() {
  return (
    <div className="theme-customer min-h-dvh">
      <header className="bg-gradient-to-br from-ember-700 via-ember-500 to-[#E9902B] px-5 pb-24 pt-14 text-center text-white">
        <p aria-hidden="true" className="text-4xl">🍛 🫓 🍢 🥭</p>
        <h1 className="mt-4 font-display text-7xl font-bold tracking-tight sm:text-8xl">Zaika</h1>
        <p className="mx-auto mt-3 max-w-md font-display text-xl text-cream">Good food, warm welcome, and no waiting to order.</p>
      </header>

      <main className="mx-auto -mt-14 max-w-3xl px-5 pb-12">
        <ol className="grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, note }, i) => (
            <li key={title} className="card-light p-5 text-center">
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-cream-deep text-ember-600"><Icon size={26} /></span>
              <h2 className="mt-3 font-display text-2xl font-bold text-ink">{i + 1}. {title}</h2>
              <p className="mt-1 text-sm text-ink-soft">{note}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 text-center">
          <Link to="/login" className="btn btn-ghost-light"><ChefHat size={16} /> Staff sign in</Link>
        </div>
      </main>
    </div>
  );
}
