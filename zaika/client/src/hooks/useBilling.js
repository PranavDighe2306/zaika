import { useCallback, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { friendlyDbError } from '../lib/orderFlow.js';
import { useLiveTable } from './useLiveTable.js';

const ORDER_SELECT = 'id, order_number, table_id, bill_id, status, subtotal, created_at, order_items(item_name, quantity, unit_price, line_total)';

/** An online attempt counts as "in progress" for 15 minutes (same rule as the database). */
const fresh = (iso) => Date.now() - new Date(iso).getTime() < 15 * 60000;

/** Open and recently paid bills, tables waiting to be billed, and the actions on them. All writes are database functions. */
export function useBilling() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const [state, setState] = useState({ loading: true, error: null, bills: [], tables: [], orders: [], payments: [] });

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const [b, t, o] = await Promise.all([
      supabase.from('bills').select('id, bill_number, table_id, table_number, subtotal, cgst, sgst, discount, total_amount, status, paid_at, created_at')
        .eq('restaurant_id', rid).in('status', ['open', 'paid']).gte('created_at', since).order('created_at', { ascending: false }),
      supabase.from('restaurant_tables').select('id, number, status, session_started_at').eq('restaurant_id', rid).order('number'),
      supabase.from('orders').select(ORDER_SELECT).eq('restaurant_id', rid).neq('status', 'cancelled').gte('created_at', since),
    ]);
    if (b.error || t.error || o.error) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load billing. Check your connection.' }));
      return;
    }
    const ids = b.data.map((x) => x.id);
    const p = ids.length
      ? await supabase.from('payments').select('id, bill_id, method, amount, status, created_at').in('bill_id', ids)
      : { data: [], error: null };
    if (p.error) { setState((s) => ({ ...s, loading: false, error: 'Could not load billing. Check your connection.' })); return; }
    const num = (x) => ({ ...x, subtotal: Number(x.subtotal), total_amount: Number(x.total_amount) });
    setState({
      loading: false, error: null,
      bills: b.data.map((x) => ({ ...x, subtotal: Number(x.subtotal), cgst: Number(x.cgst), sgst: Number(x.sgst), discount: Number(x.discount), total_amount: Number(x.total_amount) })),
      tables: t.data, orders: o.data.map(num), payments: p.data.map((x) => ({ ...x, amount: Number(x.amount) })),
    });
  }, [rid]);

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['bills', 'payments', 'orders', 'restaurant_tables'], load });

  const derived = useMemo(() => {
    const tableById = Object.fromEntries(state.tables.map((t) => [t.id, t]));
    const unbilled = (tableId) => {
      const started = tableById[tableId]?.session_started_at;
      return started ? state.orders.filter((o) => o.table_id === tableId && !o.bill_id && o.created_at >= started) : [];
    };
    const readyToBill = state.tables.map((t) => ({ table: t, orders: unbilled(t.id) }))
      .filter((x) => x.orders.length > 0 && !state.bills.some((b) => b.status === 'open' && b.table_id === x.table.id));
    const withDetail = (bill) => {
      const orders = state.orders.filter((o) => o.bill_id === bill.id);
      const payments = state.payments.filter((p) => p.bill_id === bill.id);
      const lines = {};
      orders.forEach((o) => o.order_items.forEach((i) => {
        const k = `${i.item_name}|${i.unit_price}`;
        lines[k] ??= { name: i.item_name, quantity: 0, unit_price: Number(i.unit_price), line_total: 0 };
        lines[k].quantity += i.quantity; lines[k].line_total += Number(i.line_total);
      }));
      const ok = payments.find((p) => p.status === 'succeeded');
      return {
        ...bill, orders, payments, lines: Object.values(lines).sort((a, b) => a.name.localeCompare(b.name)),
        method: ok?.method ?? null,
        onlinePending: payments.some((p) => p.status === 'pending' && fresh(p.created_at)),
        newOrders: bill.status === 'open' ? unbilled(bill.table_id).length : 0,
      };
    };
    return {
      readyToBill,
      open: state.bills.filter((b) => b.status === 'open').map(withDetail),
      paid: state.bills.filter((b) => b.status === 'paid').map(withDetail),
    };
  }, [state]);

  const run = useCallback(async (name, args) => {
    const { data, error } = await supabase.rpc(name, args);
    if (error) throw friendlyDbError(error);
    await load();
    return data;
  }, [load]);

  return {
    ...state, ...derived, live, reload: load, refresh,
    generate: (tableId, discount = null) => run('generate_bill', { p_table_id: tableId, p_discount: discount }),
    voidBill: (billId) => run('void_bill', { p_bill_id: billId }),
    recordCash: (billId) => run('record_cash_payment', { p_bill_id: billId }),
  };
}
