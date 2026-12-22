import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useLiveTable } from './useLiveTable.js';

export const RANGES = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7 days' },
  { id: '30d', label: '30 days' },
];

const n = (v) => Number(v ?? 0);

/** Analytics for the signed-in restaurant. All aggregation happens in the database (get_analytics). */
export function useAnalytics() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const [range, setRange] = useState('7d');
  const [state, setState] = useState({ loading: true, error: null, data: null });
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const load = useCallback(async () => {
    const asked = rangeRef.current;
    const { data, error } = await supabase.rpc('get_analytics', { p_restaurant: rid, p_range: asked });
    if (asked !== rangeRef.current) return;               // a newer range was chosen meanwhile
    if (error || !data) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load analytics. Check your connection and try again.' }));
      return;
    }
    setState({
      loading: false, error: null,
      data: {
        ...data,
        revenue: n(data.revenue), sales_today: n(data.sales_today), revenue_all_time: n(data.revenue_all_time), avg_order_value: n(data.avg_order_value),
        trend: data.trend.map((p) => ({ ...p, revenue: n(p.revenue), orders: n(p.orders) })),
        popular_dishes: data.popular_dishes.map((d) => ({ ...d, sales: n(d.sales) })),
        categories: data.categories.map((c) => ({ ...c, sales: n(c.sales) })),
        payment_methods: data.payment_methods.map((m) => ({ ...m, amount: n(m.amount) })),
      },
    });
  }, [rid]);

  const { live, refresh } = useLiveTable({ restaurantId: rid, tables: ['orders', 'bills', 'restaurant_tables'], load });

  useEffect(() => { setState((s) => ({ ...s, loading: true })); refresh(); }, [range, refresh]);

  return { ...state, range, setRange, live, reload: load };
}
