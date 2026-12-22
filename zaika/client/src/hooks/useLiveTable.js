import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';

/**
 * Shared plumbing for staff screens: run `load` now, and again (debounced) whenever Supabase Realtime
 * reports a change to any of `tables` for this restaurant. Also reloads when the socket (re)connects and
 * when the tab becomes visible, and polls every 20 s while the socket is down, so a dropped connection
 * can never leave a screen silently stale. `live` tells the UI whether the socket is connected.
 */
export function useLiveTable({ restaurantId, tables, load }) {
  const [live, setLive] = useState(false);
  const timer = useRef(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => loadRef.current(), 250);
  }, []);

  useEffect(() => {
    loadRef.current();
    let channel = supabase.channel(`staff-${tables.join('-')}-${crypto.randomUUID()}`);
    tables.forEach((table) => {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `restaurant_id=eq.${restaurantId}` }, refresh);
    });
    channel.subscribe((status) => {
      const ok = status === 'SUBSCRIBED';
      setLive(ok);
      if (ok) refresh();                       // catch anything missed while disconnected
    });
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [restaurantId, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (live) return undefined;
    const id = setInterval(() => loadRef.current(), 20000);
    return () => clearInterval(id);
  }, [live]);

  return { live, refresh };
}
