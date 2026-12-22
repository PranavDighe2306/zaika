import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert, DatabaseZap } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_HOME } from '../../config/roles.js';

const Screen = ({ children }) => (
  <div className="theme-dash grid min-h-dvh place-items-center p-6 text-center">{children}</div>
);

/** Route guard: signed in, has a staff record, and holds one of the allowed roles. */
export default function RequireRole({ allow }) {
  const { status, session, membership, loadError, signOut } = useAuth();
  const location = useLocation();

  if (status === 'unconfigured') {
    return (
      <Screen>
        <div className="max-w-md">
          <DatabaseZap className="mx-auto mb-3 text-ember-300" size={32} />
          <h1 className="font-display text-2xl font-bold text-cream">Connect Supabase first</h1>
          <p className="mt-2 text-sm text-coal-300">
            Add <code className="text-ember-300">VITE_SUPABASE_URL</code> and <code className="text-ember-300">VITE_SUPABASE_ANON_KEY</code> to
            <code className="text-ember-300"> client/.env</code>, then restart the dev server. Steps are in supabase/README.md.
          </p>
        </div>
      </Screen>
    );
  }
  if (status === 'loading') {
    return <Screen><Loader2 className="animate-spin text-ember-400" size={28} aria-label="Loading" /></Screen>;
  }
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  if (!membership) {
    return (
      <Screen>
        <div className="max-w-md">
          <ShieldAlert className="mx-auto mb-3 text-status-bill" size={32} />
          <h1 className="font-display text-2xl font-bold text-cream">No restaurant access</h1>
          <p className="mt-2 text-sm text-coal-300">
            {loadError ?? 'Your account is not linked to a restaurant, or it has been deactivated. Ask an admin to add you.'}
          </p>
          <button className="btn btn-ghost-dark mt-5" onClick={signOut}>Sign out</button>
        </div>
      </Screen>
    );
  }
  if (!allow.includes(membership.role)) return <Navigate to={ROLE_HOME[membership.role]} replace />;
  return <Outlet />;
}
