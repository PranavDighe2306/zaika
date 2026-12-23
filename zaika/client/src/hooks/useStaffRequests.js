import { useCallback, useRef, useState } from 'react';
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

/** Open and acknowledged guest requests, live. New ones raise a toast. */
export function useStaffRequests() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: null, requests: [] });
  const seen = useRef(null);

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
      announce(fresh.map(alertText));
      fresh.forEach((r) => toast.success(alertText(r)));
    }
    seen.current = new Set(data.map((r) => r.id));
    setState({ loading: false, error: null, requests: data });
  }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['waiter_requests'], load });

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
