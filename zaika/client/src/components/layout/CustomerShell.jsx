import { useMemo } from 'react';
import { NavLink, Outlet, useParams } from 'react-router-dom';
import { Loader2, QrCode, WifiOff } from 'lucide-react';
import { customerNav } from '../../config/nav.js';
import { CartProvider, useCart } from '../../context/CartContext.jsx';
import { TableSessionProvider, useTableSession } from '../../context/TableSessionContext.jsx';
import { isSupabaseConfigured } from '../../lib/supabaseClient.js';
import { cn } from '../../lib/cn.js';
import HelpSheet from '../customer/HelpSheet.jsx';
import OrderAlerts from '../customer/OrderAlerts.jsx';

function Frame() {
  const { token } = useParams();
  const { count } = useCart();
  const { restaurant, table, orders } = useTableSession();
  const base = `/t/${token}`;
  const activeOrders = orders.list.filter((o) => !['served', 'completed', 'cancelled'].includes(o.status)).length;

  return (
    <div className="theme-customer min-h-dvh">
      <OrderAlerts orders={orders.list} />
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-cream-line bg-cream/90 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))] backdrop-blur">
          <div>
            <p className="font-display text-xl font-bold leading-tight tracking-tight text-ink">{restaurant.name}</p>
            <p className="text-xs text-ink-soft">Dine-in · {restaurant.city}</p>
          </div>
          <div className="flex items-center gap-2.5">
            <HelpSheet />
            <div className="rounded-xl bg-ember-500 px-3 py-1.5 text-center text-white shadow-glow">
              <p className="text-[10px] font-semibold leading-none opacity-90">Table</p>
              <p className="font-display text-xl font-bold leading-tight">{table.number}</p>
            </div>
          </div>
        </header>

        <main className="flex-1 px-5 py-6 pb-36"><Outlet /></main>

        <nav aria-label="Customer navigation" className="fixed inset-x-0 bottom-0 z-20 border-t border-cream-line bg-cream-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <ul className="mx-auto flex max-w-lg">
            {customerNav.map(({ to, label, icon: Icon, end }) => (
              <li key={label} className="flex-1">
                <NavLink
                  to={to ? `${base}/${to}` : base}
                  end={end}
                  className={({ isActive }) => cn(
                    'relative flex flex-col items-center gap-1 py-2.5 text-xs font-semibold transition-colors',
                    isActive ? 'text-ember-600' : 'text-ink-faint hover:text-ink'
                  )}
                >
                  <span className="relative">
                    <Icon size={20} />
                    {label === 'Cart' && count > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-ember-500 px-1 text-[10px] font-bold text-white">{count}</span>
                    )}
                    {label === 'Orders' && activeOrders > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-status-ordering px-1 text-[10px] font-bold text-white">{activeOrders}</span>
                    )}
                  </span>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}

function Message({ icon: Icon, title, children }) {
  return (
    <div className="theme-customer grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <Icon className="mx-auto mb-4 text-ink-faint" size={36} />
        <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
        <p className="mt-2 text-sm text-ink-soft">{children}</p>
      </div>
    </div>
  );
}

/** Waits for the QR token to be checked by the database before showing anything table-specific. */
function Gate() {
  const { token } = useParams();
  const { status, restaurant, error } = useTableSession();
  const rates = useMemo(
    () => ({ cgst: Number(restaurant?.cgst_rate ?? 0.025), sgst: Number(restaurant?.sgst_rate ?? 0.025) }),
    [restaurant]
  );

  if (!isSupabaseConfigured) {
    return <Message icon={WifiOff} title="Ordering is not set up yet">Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <code>client/.env</code> and restart the dev server.</Message>;
  }
  if (status === 'loading') {
    return <div className="theme-customer grid min-h-dvh place-items-center"><Loader2 className="animate-spin text-ember-500" size={28} aria-label="Loading" /></div>;
  }
  if (status === 'invalid') {
    return <Message icon={QrCode} title="This table code isn’t valid">The QR code may be out of date, or the restaurant isn’t taking orders. Please scan the code on your table again or ask a member of staff.</Message>;
  }
  if (status === 'error') {
    return <Message icon={WifiOff} title="Couldn’t reach the restaurant">{error} Check your connection and reload the page.</Message>;
  }
  return <CartProvider key={token} rates={rates}><Frame /></CartProvider>;
}

export default function CustomerShell() {
  const { token } = useParams();
  return <TableSessionProvider token={token}><Gate /></TableSessionProvider>;
}
