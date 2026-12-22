import { useCallback, useEffect, useState } from 'react';
import { fetchMenu } from '../lib/guestApi.js';

/** Live menu for a restaurant, straight from the database. */
export function useMenu(restaurantId) {
  const [state, setState] = useState({ loading: true, error: null, categories: [], items: [] });

  const load = useCallback(() => {
    if (!restaurantId) return undefined;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetchMenu(restaurantId)
      .then((m) => !cancelled && setState({ loading: false, error: null, ...m }))
      .catch((e) => !cancelled && setState((s) => ({ ...s, loading: false, error: e.message })));
    return () => { cancelled = true; };
  }, [restaurantId]);

  useEffect(() => load(), [load]);
  return { ...state, reload: load };
}
