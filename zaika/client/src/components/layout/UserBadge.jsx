import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { ROLE_LABEL } from '../../config/roles.js';

export default function UserBadge() {
  const { membership, signOut } = useAuth();
  const navigate = useNavigate();
  if (!membership) return null;

  return (
    <div className="mt-auto border-t border-coal-600 px-3 pt-4">
      <p className="truncate text-sm font-semibold text-cream">{membership.name}</p>
      <p className="truncate text-xs text-coal-300">
        {ROLE_LABEL[membership.role]}{membership.station ? ` · ${membership.station}` : ''} · {membership.restaurant?.name}
      </p>
      <button
        className="mt-3 flex items-center gap-2 text-sm font-medium text-coal-300 hover:text-ember-300"
        onClick={async () => { await signOut(); navigate('/login'); }}
      >
        <LogOut size={16} /> Sign out
      </button>
    </div>
  );
}
