import { useCallback, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { friendlyDbError } from '../lib/orderFlow.js';
import { announce } from './chime.js';
import { useLiveTable } from './useLiveTable.js';

const SELECT = 'id, order_number, table_id, table_number, status, subtotal, cgst, sgst, total_amount, notes, created_at, ' +
  'order_items(id, item_name, quantity, unit_price, line_total, station, kitchen_status)';

const orderText = (o) => `Order from Table ${o.table_number} (#${o.order_number})`;

/** Orders from the last 24 h for the signed-in restaurant, live. New arrivals raise a toast. */
export function useStaffOrders() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const toast = useToast();
  const [state, setState] = useState({ loading: true, error: null, orders: [] });
  const seen = useRef(null);                    // null until the first load, so old orders don't alert

  const statuses = useRef(new Map());
  // "Ready to serve" goes to the table's waiter, or to everyone if nobody is assigned.
  const announceReady = async (list) => {
    if (!list.length) return;
    const { data } = await supabase.from('restaurant_tables').select('id, assigned_staff_id').eq('restaurant_id', rid);
    const owner = new Map((data ?? []).map((t) => [t.id, t.assigned_staff_id]));
    const texts = list.filter((o) => !owner.get(o.table_id) || owner.get(o.table_id) === membership.id)
      .map((o) => `Table ${o.table_number} is ready to serve`);
    announce(texts);
    texts.forEach((t) => toast.success(t));
  };

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase.from('orders').select(SELECT)
      .eq('restaurant_id', rid).gte('created_at', since).order('created_at', { ascending: false }).limit(200);
    if (error) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load orders. Check your connection.' }));
      return;
    }
    const orders = data.map((o) => ({
      ...o, subtotal: Number(o.subtotal), total_amount: Number(o.total_amount),
      items: (o.order_items ?? []).slice().sort((a, b) => a.item_name.localeCompare(b.item_name)),
    }));
    if (seen.current) {
      const fresh = orders.filter((o) => !seen.current.has(o.id) && o.status === 'pending');
      announce(fresh.map(orderText));
      fresh.forEach((o) => toast.success(orderText(o)));
    }
    announceReady(orders.filter((o) => o.status === 'ready' && statuses.current.has(o.id) && statuses.current.get(o.id) !== 'ready'));
    statuses.current = new Map(orders.map((o) => [o.id, o.status]));
    seen.current = new Set(orders.map((o) => o.id));
    setState({ loading: false, error: null, orders });
  }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['orders', 'order_items'], load });

  /** Optimistic; the database has the final say (invalid jumps and forbidden cancels are rejected). */
  const setStatus = useCallback(async (id, status) => {
    setState((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? { ...o, status } : o)) }));
    const { error } = await supabase.from('orders').update({ status }).eq('id', id);
    if (error) { await load(); throw friendlyDbError(error); }
    refresh();
  }, [load, refresh]);

  return { ...state, live, reload: load, setStatus };
}
