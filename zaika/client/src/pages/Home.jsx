import { Link } from 'react-router-dom';
import { Smartphone, ChefHat, Users, ShieldCheck } from 'lucide-react';
import StatusDot from '../components/ui/StatusDot.jsx';

const doors = [
  { to: '/t/demo-token', icon: Smartphone, name: 'Customer', note: 'What a guest sees after scanning the table QR.', tone: 'light' },
  { to: '/staff', icon: Users, name: 'Staff', note: 'Floor, orders and waiter requests.', tone: 'dark' },
  { to: '/kitchen', icon: ChefHat, name: 'Kitchen', note: 'Station queues and preparation timers.', tone: 'dark' },
  { to: '/admin', icon: ShieldCheck, name: 'Admin', note: 'Menu, tables, team and analytics.', tone: 'dark' },
];

/** Development launcher. Replaced by role-based sign-in redirects in Phase 4. */
export default function Home() {
  return (
    <div className="theme-dash relative min-h-dvh overflow-hidden px-5 py-16 sm:px-10">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[48rem] -translate-x-1/2 rounded-full bg-ember-500/20 blur-3xl" />
      <div className="relative mx-auto max-w-4xl">
        <p className="font-display text-6xl font-bold tracking-tight text-cream sm:text-7xl">Zaika</p>
        <p className="mt-3 flex items-center gap-2 text-coal-300">
          <StatusDot status="occupied" live /> Choose a surface. Staff areas ask you to sign in.
        </p>

        <Link to="/login" className="btn btn-primary-glow mt-6">Staff sign in</Link>

        <div className="mt-10 grid gap-4 sm:grid-cols-2">
          {doors.map(({ to, icon: Icon, name, note, tone }) => (
            <Link
              key={to}
              to={to}
              className={tone === 'light'
                ? 'group rounded-2xl border border-cream-line bg-cream p-6 text-ink transition-transform hover:-translate-y-0.5 hover:shadow-glow'
                : 'group rounded-2xl border border-coal-500 bg-coal-700 p-6 transition-all hover:-translate-y-0.5 hover:border-ember-500/60 hover:shadow-glow'}
            >
              <Icon className={tone === 'light' ? 'text-ember-600' : 'text-ember-300'} size={26} />
              <h2 className={`mt-5 font-display text-2xl font-bold ${tone === 'light' ? 'text-ink' : 'text-cream'}`}>{name}</h2>
              <p className={`mt-1 text-sm ${tone === 'light' ? 'text-ink-soft' : 'text-coal-300'}`}>{note}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
