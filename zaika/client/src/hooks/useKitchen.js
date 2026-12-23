import { useCallback, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { friendlyDbError } from '../lib/orderFlow.js';
import { buildTickets } from '../lib/kitchen.js';
import { announce } from './chime.js';
import { useLiveTable } from './useLiveTable.js';

const SELECT = 'id, order_number, table_number, status, notes, created_at, ' +
  'order_items(id, item_name, quantity, station, kitchen_status, started_at, ready_at)';

/**
 * Live kitchen tickets. Which lines come back is decided by Row Level Security, so a station cook
 * only ever receives their own station's lines; the page filters further only for convenience.
 */
export function useKitchen() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: null, orders: [] });
  const seen = useRef(null);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase.from('orders').select(SELECT)
      .eq('restaurant_id', rid).in('status', ['pending', 'accepted', 'preparing', 'ready'])
      .gte('created_at', since).order('created_at', { ascending: true }).limit(200);
    if (error) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load the kitchen. Check your connection.' }));
      return;
    }
    const orders = data
      .map((o) => ({ ...o, items: (o.order_items ?? []).sort((a, b) => a.item_name.localeCompare(b.item_name)) }))
      .filter((o) => o.items.length > 0);
    if (seen.current) {
      const fresh = orders.filter((o) => !seen.current.has(o.id));
      announce(fresh.map((o) => `New ticket: Table ${o.table_number}`));
      fresh.forEach((o) => toast.success(`New ticket: Table ${o.table_number}`));
    }
    seen.current = new Set(orders.map((o) => o.id));
    setState({ loading: false, error: null, orders });
  }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['orders', 'order_items'], load });
  const tickets = useMemo(() => buildTickets(state.orders), [state.orders]);

  /** Moves one ticket's lines forward. The database enforces pending -> preparing -> ready and stamps times. */
  const advance = useCallback(async (ticket, to) => {
    const ids = (status) => ticket.items.filter((i) => i.kitchen_status === status).map((i) => i.id);
    const step = async (from, next) => {
      const list = ids(from);
      if (!list.length) return;
      const { error } = await supabase.from('order_items').update({ kitchen_status: next }).in('id', list);
      if (error) throw error;
    };
    try {
      if (to === 'preparing') await step('pending', 'preparing');
      else { await step('pending', 'preparing'); await step('preparing', 'ready'); }
    } catch (e) { await load(); throw friendlyDbError(e); }
    refresh();
  }, [load, refresh]);

  return { ...state, tickets, live, reload: load, advance };
}
