import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { findFreeSpot } from '../lib/floor.js';

/** Turn a database error into a message a person can act on. */
function friendly(error) {
  if (error.code === '23505') return new Error('That table number is already in use.');
  if (error.code === 'P0001') return new Error(error.message);
  if (error.code === '42501') return new Error('You do not have permission to do that.');
  return new Error('Could not save your change. Check your connection and try again.');
}

/** Tables for the signed-in restaurant, kept in sync through Supabase Realtime. */
export function useTables() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const timer = useRef(null);

  const load = useCallback(async () => {
    const [t, o] = await Promise.all([
      supabase.from('restaurant_tables').select('*').eq('restaurant_id', rid).order('number'),
      supabase.from('orders').select('table_id').eq('restaurant_id', rid)
        .not('status', 'in', '(completed,cancelled)').not('table_id', 'is', null),
    ]);
    if (t.error || o.error) {
      setError('Could not load the floor. Check your connection and try again.');
      setLoading(false);
      return;
    }
    const counts = {};
    o.data.forEach((r) => { counts[r.table_id] = (counts[r.table_id] ?? 0) + 1; });
    setTables(t.data.map((r) => ({ ...r, pos_x: Number(r.pos_x), pos_y: Number(r.pos_y), active_orders: counts[r.id] ?? 0 })));
    setError(null);
    setLoading(false);
  }, [rid]);

  useEffect(() => {
    load();
    const refresh = () => { clearTimeout(timer.current); timer.current = setTimeout(load, 300); };
    const channel = supabase.channel(`floor-${rid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'restaurant_tables', filter: `restaurant_id=eq.${rid}` }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter: `restaurant_id=eq.${rid}` }, refresh)
      .subscribe();
    return () => { clearTimeout(timer.current); supabase.removeChannel(channel); };
  }, [load, rid]);

  /** Optimistic update; reloads and throws if the database refuses it. */
  const patch = useCallback(async (id, values) => {
    setTables((prev) => prev.map((t) => (t.id === id ? { ...t, ...values } : t)));
    const { error: err } = await supabase.from('restaurant_tables').update(values).eq('id', id);
    if (err) { await load(); throw friendly(err); }
  }, [load]);

  const addTable = useCallback(async ({ number, capacity, status, area, assigned_staff_id }) => {
    const spot = findFreeSpot(tables);
    const { data, error: err } = await supabase.from('restaurant_tables')
      .insert({ restaurant_id: rid, number, capacity, status, area, assigned_staff_id, pos_x: spot.x, pos_y: spot.y })
      .select().single();
    if (err) throw friendly(err);
    await load();
    return data;
  }, [rid, tables, load]);

  const removeTable = useCallback(async (id) => {
    const { error: err } = await supabase.from('restaurant_tables').delete().eq('id', id);
    if (err) throw friendly(err);
    setTables((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const regenerateToken = useCallback(async (id) => {
    const { data, error: err } = await supabase.rpc('regenerate_table_token', { p_table_id: id });
    if (err) throw friendly(err);
    setTables((prev) => prev.map((t) => (t.id === id ? { ...t, qr_token: data } : t)));
  }, []);

  return {
    tables, loading, error, reload: load,
    addTable, removeTable, regenerateToken,
    updateTable: patch,
    moveTable: (id, pos_x, pos_y) => patch(id, { pos_x, pos_y }),
  };
}
