import { BRAND } from '../config/brand.js';
import { Link } from 'react-router-dom';
import { QrCode, UtensilsCrossed, BellRing, ChefHat } from 'lucide-react';

const steps = [
  { icon: QrCode, title: 'Scan', note: 'Point your camera at the QR code on your table.' },
  { icon: UtensilsCrossed, title: 'Order', note: 'Pick your dishes. They go straight to the kitchen.' },
  { icon: BellRing, title: 'Relax', note: 'Follow your food, call a waiter or play a game.' },
];

const DISHES = ['🍛', '🫓', '🍢', '🥭', '🍨', '🥟', '☕', '🍚'];

// A ring of dishes turning in 3D, and step cards that stand up as the page opens.
const DEPTH_CSS = `
.zk-stage { perspective: 700px; height: 150px; display: grid; place-items: center; }
.zk-ring { position: relative; width: 0; height: 0; transform-style: preserve-3d; animation: zk-spin 16s linear infinite; }
.zk-dish { position: absolute; left: -32px; top: -32px; width: 64px; height: 64px; display: grid; place-items: center; font-size: 34px;
  border-radius: 50%; background: radial-gradient(circle at 32% 28%, #fff, #F8E8D2 70%, #D9B98C);
  box-shadow: 0 14px 18px -6px rgba(40,8,0,.55); transform: rotateY(var(--a)) translateZ(125px); }
.zk-title { text-shadow: 0 1px 0 #d9774f, 0 2px 0 #b9542f, 0 3px 0 #9c3f20, 0 4px 0 #7f2f16, 0 5px 0 #66220f, 0 14px 20px rgba(40,8,0,.5); }
.zk-step { transform-origin: top; animation: zk-stand .8s ease-out backwards; }
@keyframes zk-spin { from { transform: rotateX(-16deg) rotateY(0); } to { transform: rotateX(-16deg) rotateY(360deg); } }
@keyframes zk-stand { from { transform: perspective(600px) rotateX(-70deg); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .zk-ring, .zk-step { animation: none; } .zk-ring { transform: rotateX(-16deg); } }
`;

/** Public front page. Guests order from their table’s QR code; staff sign in from here. */
export default function Home() {
  return (
    <div className="theme-customer min-h-dvh">
      <header className="bg-gradient-to-br from-ember-700 via-ember-500 to-[#E9902B] px-5 pb-24 pt-14 text-center text-white">
        <style>{DEPTH_CSS}</style>
        <div aria-hidden="true" className="zk-stage">
          <div className="zk-ring">
            {DISHES.map((d, i) => <span key={d} className="zk-dish" style={{ '--a': `${i * 45}deg` }}>{d}</span>)}
          </div>
        </div>
        <h1 className="zk-title mt-4 font-display text-7xl font-bold tracking-tight sm:text-8xl">{BRAND.name}</h1>
        <p className="mx-auto mt-3 max-w-md font-display text-xl text-cream">{BRAND.tagline}</p>
      </header>

      <main className="mx-auto -mt-14 max-w-3xl px-5 pb-12">
        <ol className="grid gap-4 sm:grid-cols-3">
          {steps.map(({ icon: Icon, title, note }, i) => (
            <li key={title} className="card-light zk-step p-5 text-center" style={{ animationDelay: `${i * 0.15}s` }}>
              <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-cream-deep text-ember-600"><Icon size={26} /></span>
              <h2 className="mt-3 font-display text-2xl font-bold text-ink">{i + 1}. {title}</h2>
              <p className="mt-1 text-sm text-ink-soft">{note}</p>
            </li>
          ))}
        </ol>
        <div className="mt-10 text-center">
          <Link to="/queue" className="btn btn-primary mr-3">Join waiting queue</Link>
          <Link to="/book" className="btn btn-primary mr-3">Book a table</Link>
          <Link to="/login" className="btn btn-ghost-light"><ChefHat size={16} /> Staff sign in</Link>
        </div>
      </main>
    </div>
  );
}
