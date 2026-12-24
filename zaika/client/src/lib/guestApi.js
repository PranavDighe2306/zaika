import { supabase } from './supabaseClient.js';

/**
 * Everything a guest (no account) can do goes through these database functions.
 * They take the QR token and re-validate it, prices and quantities on the server.
 */
function db() {
  if (!supabase) throw new Error('Supabase is not configured. Add the keys to client/.env.');
  return supabase;
}

async function rpc(name, args) {
  const { data, error } = await db().rpc(name, args);
  if (error) {
    // The SQL functions raise short, guest-readable messages. Network errors get a generic one.
    const friendly = error.code === 'P0001' || error.code === '22P02' ? error.message : null;
    throw new Error(friendly ?? 'Something went wrong. Please check your connection and try again.');
  }
  return data;
}

export const getTableSession = (token) => rpc('get_table_session', { p_token: token });
export const getSessionOrders = (token) => rpc('get_session_orders', { p_token: token });

/** items: [{ menu_item_id, quantity }]. Only ids and quantities are sent; the server prices the order. */
export const placeOrder = (token, items, notes) =>
  rpc('place_order', { p_token: token, p_items: items, p_notes: notes?.trim() || null });

export async function fetchMenu(restaurantId) {
  const [cats, items] = await Promise.all([
    db().from('menu_categories').select('id, name, sort_order').eq('restaurant_id', restaurantId).order('sort_order'),
    db().from('menu_items')
      .select('id, category_id, name, description, price, image_url, is_veg, is_available, sort_order, name_mr, is_special')
      .eq('restaurant_id', restaurantId).order('sort_order'),
  ]);
  if (cats.error || items.error) throw new Error('Could not load the menu. Please try again.');
  return { categories: cats.data, items: items.data.map((i) => ({ ...i, price: Number(i.price), description: i.description ?? '' })) };
}

export const getOpenRequests = (token) => rpc('get_open_requests', { p_token: token });
/** type: 'waiter' | 'water' | 'napkins' | 'bill'. Asking twice for the same thing is harmless: the database returns the open one. */
export const createRequest = (token, type) => rpc('create_waiter_request', { p_token: token, p_type: type });

export const getSessionBill = (token) => rpc('get_session_bill', { p_token: token });
