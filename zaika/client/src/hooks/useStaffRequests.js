import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { friendlyDbError } from '../lib/orderFlow.js';
import { announce } from './chime.js';
import { useLiveTable } from './useLiveTable.js';

export const REQUEST_LABEL = { waiter: 'Waiter call', water: 'Water', napkins: 'Napkins', bill: 'Bill request' };

const alertText = (r) => (r.type === 'waiter'
  ? `Table ${r.table_number} is calling`
  : `Waiter for Table ${r.table_number}: ${REQUEST_LABEL[r.type].toLowerCase()}`);

const REMIND_AFTER_MS = 60_000;

/** Open and acknowledged guest requests, live. New ones raise a toast. */
export function useStaffRequests() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: null, requests: [] });
  const seen = useRef(null);

  // Alerts for an assigned table go only to its waiter. Unassigned tables alert everyone.
  const forMe = async (list) => {
    if (!list.length) return list;
    const { data } = await supabase.from('restaurant_tables').select('id, assigned_staff_id').eq('restaurant_id', rid);
    if (!data) return list; // better to alert too many people than nobody
    const owner = new Map(data.map((t) => [t.id, t.assigned_staff_id]));
    return list.filter((r) => !owner.get(r.table_id) || owner.get(r.table_id) === membership.id);
  };

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('waiter_requests')
      .select('id, table_id, table_number, type, status, note, created_at')
      .eq('restaurant_id', rid).in('status', ['open', 'acknowledged']).order('created_at', { ascending: true });
    if (error) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load requests. Check your connection.' }));
      return;
    }
    if (seen.current) {
      const fresh = data.filter((r) => !seen.current.has(r.id));
      forMe(fresh).then((mine) => {
        announce(mine.map(alertText));
        mine.forEach((r) => toast.success(alertText(r)));
      });
    }
    seen.current = new Set(data.map((r) => r.id));
    setState({ loading: false, error: null, requests: data });
  }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['waiter_requests'], load });

  // Repeat the alert each minute for calls nobody has acknowledged or finished.
  const openRef = useRef([]);
  openRef.current = state.requests.filter((r) => r.status === 'open');
  const alertedAt = useRef(new Map());
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const due = openRef.current.filter((r) => {
        if (!alertedAt.current.has(r.id)) alertedAt.current.set(r.id, now);
        return now - alertedAt.current.get(r.id) >= REMIND_AFTER_MS;
      });
      due.forEach((r) => alertedAt.current.set(r.id, now));
      forMe(due).then((mine) => {
        const messages = mine.map((r) => `Still waiting. ${alertText(r)}`);
        announce(messages);
        messages.forEach((m) => toast.success(m));
      });
    }, 5000);
    return () => clearInterval(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setStatus = useCallback(async (id, status) => {
    const { error } = await supabase.from('waiter_requests').update({ status }).eq('id', id);
    if (error) { await load(); throw friendlyDbError(error); }
    // A resolved request leaves the list; an acknowledged one stays.
    setState((s) => ({
      ...s,
      requests: status === 'resolved' ? s.requests.filter((r) => r.id !== id) : s.requests.map((r) => (r.id === id ? { ...r, status } : r)),
    }));
    refresh();
  }, [load, refresh]);

  return { ...state, live, reload: load, setStatus };
}
