import { BRAND } from '../../config/brand.js';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import { cn } from '../../lib/cn.js';
import { useAuth } from '../../context/AuthContext.jsx';
import UserBadge from './UserBadge.jsx';

function NavItems({ items, onNavigate }) {
  return (
    <ul className="space-y-1">
      {items.map(({ to, label, icon: Icon, end }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) => cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
              isActive
                ? 'bg-ember-500/15 text-ember-300 shadow-[inset_2px_0_0_#E67424]'
                : 'text-coal-300 hover:bg-coal-700 hover:text-cream'
            )}
          >
            <Icon size={18} />
            {label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

/**
 * Dark frame for staff, kitchen and admin.
 * Sidebar on large screens, slide-in drawer on tablet and phone.
 */
export default function DashboardShell({ title, nav: allNav }) {
  const [open, setOpen] = useState(false);
  const { membership } = useAuth();
  const nav = allNav.filter((i) => !i.roles || i.roles.includes(membership?.role));
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  const brand = (
    <Link to="/" className="flex items-center gap-2.5 px-3">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-ember-500 font-display text-lg font-bold text-white shadow-glow-soft">Z</span>
      <span>
        <span className="block font-display text-lg font-bold leading-none text-cream">{BRAND.name}</span>
        <span className="text-xs text-coal-300">{title}</span>
      </span>
    </Link>
  );

  return (
    <div className="theme-dash min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-8 border-r border-coal-600 bg-coal-800 px-3 py-6 lg:flex">
        {brand}
        <NavItems items={nav} />
        <UserBadge />
      </aside>

      {/* Mobile / tablet top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-coal-600 bg-coal-800/95 px-4 py-3 backdrop-blur lg:hidden">
        {brand}
        <button className="btn btn-ghost-dark !p-2" onClick={() => setOpen(true)} aria-label="Open navigation">
          <Menu size={20} />
        </button>
      </header>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/60 lg:hidden"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
            />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col gap-8 border-r border-coal-600 bg-coal-800 px-3 py-6 lg:hidden"
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
              transition={{ type: 'tween', duration: 0.2 }}
              role="dialog" aria-label="Navigation"
            >
              <button className="absolute right-3 top-3 text-coal-300 hover:text-cream" onClick={() => setOpen(false)} aria-label="Close navigation">
                <X size={20} />
              </button>
              {brand}
              <NavItems items={nav} onNavigate={() => setOpen(false)} />
              <UserBadge />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main className="min-w-0 p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
