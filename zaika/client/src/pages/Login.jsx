import { BRAND } from '../config/brand.js';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ROLE_HOME } from '../config/roles.js';

export default function Login() {
  const { status, session, membership, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (status === 'ready' && session && membership) return <Navigate to={ROLE_HOME[membership.role]} replace />;

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Enter a valid email address.';
    if (!password) found.password = 'Enter your password.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    const message = await signIn(email.trim(), password);
    if (message) setErrors({ form: message });
    setSubmitting(false);
  };

  return (
    <div className="theme-dash relative grid min-h-dvh place-items-center overflow-hidden p-5">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[40rem] -translate-x-1/2 rounded-full bg-ember-500/20 blur-3xl" />
      <form onSubmit={submit} noValidate className="card-dark relative w-full max-w-sm space-y-4 p-7">
        <div>
          <p className="font-display text-4xl font-bold text-cream">{BRAND.name}</p>
          <p className="mt-1 text-sm text-coal-300">Sign in to your restaurant account.</p>
        </div>

        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-coal-200">Email</label>
          <input id="email" type="email" autoComplete="email" className="input-dark" value={email}
            onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(errors.email)} />
          {errors.email && <p className="mt-1 text-xs text-status-bill" role="alert">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-coal-200">Password</label>
          <input id="password" type="password" autoComplete="current-password" className="input-dark" value={password}
            onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(errors.password)} />
          {errors.password && <p className="mt-1 text-xs text-status-bill" role="alert">{errors.password}</p>}
        </div>

        {errors.form && <p className="rounded-xl bg-status-bill/10 px-3 py-2 text-sm text-status-bill" role="alert">{errors.form}</p>}

        <button type="submit" className="btn btn-primary-glow w-full !py-3" disabled={submitting}>
          {submitting ? <><Loader2 size={16} className="animate-spin" /> Signing in</> : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
