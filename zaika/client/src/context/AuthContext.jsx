import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [membership, setMembership] = useState(null);
  const [status, setStatus] = useState(isSupabaseConfigured ? 'loading' : 'unconfigured');
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setStatus('ready');
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) { setMembership(null); setStatus('ready'); }
    });
    return () => subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;

  // Load the signed-in person's staff record (role, station, restaurant).
  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    setStatus('loading');
    setLoadError(null);
    supabase
      .from('staff')
      .select('id, role, station, restaurant_id, restaurants(name, city, cgst_rate, sgst_rate), profiles(full_name)')
      .eq('user_id', userId)
      .eq('is_active', true)
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) setLoadError('Could not load your account. Check your connection and try again.');
        setMembership(data ? {
          id: data.id, role: data.role, station: data.station, restaurant_id: data.restaurant_id,
          restaurant: data.restaurants, name: data.profiles?.full_name || session.user.email,
        } : null);
        setStatus('ready');
      });
    return () => { cancelled = true; };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return error.status === 400 || error.code === 'invalid_credentials'
        ? 'Incorrect email or password.'
        : 'Could not sign in. Check your connection and try again.';
    }
    return null;
  }, []);

  const signOut = useCallback(() => supabase.auth.signOut(), []);

  const value = useMemo(
    () => ({ status, session, membership, loadError, signIn, signOut }),
    [status, session, membership, loadError, signIn, signOut]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
