import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { useAuth } from '../context/AuthContext.jsx';
import { removeMenuImage } from '../lib/menuImages.js';

function friendly(error) {
  if (error.code === '23505') return new Error('That name is already used.');
  if (error.code === '23503' || error.code === '23001') return new Error('This category still has dishes. Move or delete them first.');
  if (error.code === '42501') return new Error('You do not have permission to change the menu.');
  if (error.code === 'P0001') return new Error(error.message);
  return new Error('Could not save your change. Check your connection and try again.');
}

const ITEM_COLUMNS = 'id, category_id, name, description, price, image_url, is_veg, is_available, station, sort_order, name_mr, is_special';

/** Full menu (including unavailable dishes) for the signed-in restaurant. Writes are enforced by RLS. */
export function useMenuAdmin() {
  const { membership } = useAuth();
  const rid = membership.restaurant_id;
  const [state, setState] = useState({ loading: true, error: null, categories: [], items: [] });

  const load = useCallback(async () => {
    const [c, i] = await Promise.all([
      supabase.from('menu_categories').select('id, name, sort_order').eq('restaurant_id', rid).order('sort_order'),
      supabase.from('menu_items').select(ITEM_COLUMNS).eq('restaurant_id', rid).order('sort_order').order('name'),
    ]);
    if (c.error || i.error) {
      setState((s) => ({ ...s, loading: false, error: 'Could not load the menu. Check your connection and try again.' }));
      return;
    }
    setState({
      loading: false, error: null, categories: c.data,
      items: i.data.map((x) => ({ ...x, price: Number(x.price), description: x.description ?? '' })),
    });
  }, [rid]);

  useEffect(() => { load(); }, [load]);

  const nextSort = (rows) => Math.max(-1, ...rows.map((r) => r.sort_order)) + 1;

  const addCategory = useCallback(async (name) => {
    const { error } = await supabase.from('menu_categories')
      .insert({ restaurant_id: rid, name: name.trim(), sort_order: nextSort(state.categories) });
    if (error) throw friendly(error);
    await load();
  }, [rid, state.categories, load]);

  const renameCategory = useCallback(async (id, name) => {
    const { error } = await supabase.from('menu_categories').update({ name: name.trim() }).eq('id', id);
    if (error) throw friendly(error);
    await load();
  }, [load]);

  const deleteCategory = useCallback(async (id) => {
    const { error } = await supabase.from('menu_categories').delete().eq('id', id);
    if (error) throw friendly(error);
    await load();
  }, [load]);

  const saveItem = useCallback(async (id, values) => {
    const row = {
      category_id: values.category_id, name: values.name.trim(),
      description: values.description.trim() || null, price: Number(values.price),
      image_url: values.image_url ?? null, is_veg: values.is_veg, is_available: values.is_available, station: values.station,
      name_mr: values.name_mr.trim() || null, is_special: values.is_special,
    };
    const q = id
      ? supabase.from('menu_items').update(row).eq('id', id)
      : supabase.from('menu_items').insert({ ...row, restaurant_id: rid, sort_order: nextSort(state.items) });
    const { error } = await q;
    if (error) throw friendly(error);
    await load();
  }, [rid, state.items, load]);

  /** Optimistic; reloads and throws if the database refuses it. */
  const setAvailable = useCallback(async (id, is_available) => {
    setState((s) => ({ ...s, items: s.items.map((x) => (x.id === id ? { ...x, is_available } : x)) }));
    const { error } = await supabase.from('menu_items').update({ is_available }).eq('id', id);
    if (error) { await load(); throw friendly(error); }
  }, [load]);

  const deleteItem = useCallback(async (item) => {
    const { error } = await supabase.from('menu_items').delete().eq('id', item.id);
    if (error) throw friendly(error);
    removeMenuImage(item.image_url);
    setState((s) => ({ ...s, items: s.items.filter((x) => x.id !== item.id) }));
  }, []);

  return { ...state, rid, reload: load, addCategory, renameCategory, deleteCategory, saveItem, setAvailable, deleteItem };
}
