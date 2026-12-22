import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';
import { createRequest, getOpenRequests, getSessionBill, getSessionOrders, getTableSession } from '../lib/guestApi.js';

const Ctx = createContext(null);

const FALLBACK_POLL_MS = 15000; // only used while the realtime channel is not connected

/**
 * Resolves the QR token into restaurant + table, and keeps this table's orders live.
 *
 * Live updates: the database broadcasts "order_changed" on a channel derived from the token.
 * On every broadcast (and on reconnect / tab focus) we re-read the orders through the token-checked
 * RPC, so the broadcast is only a nudge and the data always comes from the database.
 * If the channel is down we poll instead and show the guest that updates may be delayed.
 */
export function TableSessionProvider({ token, children }) {
  const [state, setState] = useState({ status: 'loading', session: null, error: null });
  const [orders, setOrders] = useState({ list: [], loaded: false, error: null });
  const [requests, setRequests] = useState([]);   // [{ type, status }] still open at the restaurant
  const [bill, setBill] = useState({ data: null, loaded: false, error: null });   // result of get_session_bill
  const [live, setLive] = useState(false);
  const tokenRef = useRef(token);
  tokenRef.current = token;

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading', session: null, error: null });
    setOrders({ list: [], loaded: false, error: null });
    setRequests([]);
    setBill({ data: null, loaded: false, error: null });
    getTableSession(token)
      .then((session) => {
        if (cancelled) return;
        if (!session) setState({ status: 'invalid', session: null, error: null });
        else setState({ status: 'ready', session, error: null });
      })
      .catch((e) => !cancelled && setState({ status: 'error', session: null, error: e.message }));
    return () => { cancelled = true; };
  }, [token]);

  const refreshOrders = useCallback(async () => {
    const forToken = tokenRef.current;
    try {
      const list = await getSessionOrders(forToken);
      if (tokenRef.current === forToken) setOrders({ list: list ?? [], loaded: true, error: null });
    } catch (e) {
      if (tokenRef.current === forToken) setOrders((o) => ({ ...o, loaded: true, error: e.message }));
    }
  }, []);

  const refreshRequests = useCallback(async () => {
    const forToken = tokenRef.current;
    try {
      const list = await getOpenRequests(forToken);
      if (tokenRef.current === forToken) setRequests(list ?? []);
    } catch { /* keep the last known state; the next broadcast or poll retries */ }
  }, []);

  const refreshBill = useCallback(async () => {
    const forToken = tokenRef.current;
    try {
      const data = await getSessionBill(forToken);
      if (tokenRef.current === forToken) setBill({ data, loaded: true, error: null });
    } catch (e) {
      if (tokenRef.current === forToken) setBill((b) => ({ ...b, loaded: true, error: e.message }));
    }
  }, []);

  /** Throws a guest-readable Error on failure. */
  const requestHelp = useCallback(async (type) => {
    await createRequest(tokenRef.current, type);
    await refreshRequests();
  }, [refreshRequests]);

  const channelName = state.session?.channel;

  useEffect(() => {
    if (state.status !== 'ready' || !channelName || !supabase) return undefined;
    refreshOrders();
    refreshRequests();
    refreshBill();

    const channel = supabase
      .channel(channelName)
      .on('broadcast', { event: 'order_changed' }, () => refreshOrders())
      .on('broadcast', { event: 'request_changed' }, () => refreshRequests())
      .on('broadcast', { event: 'bill_changed' }, () => { refreshBill(); refreshOrders(); })
      .subscribe((status) => {
        const connected = status === 'SUBSCRIBED';
        setLive(connected);
        if (connected) { refreshOrders(); refreshRequests(); refreshBill(); } // catch anything missed while disconnected
      });

    const onVisible = () => { if (document.visibilityState === 'visible') { refreshOrders(); refreshRequests(); refreshBill(); } };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
      setLive(false);
    };
  }, [state.status, channelName, refreshOrders, refreshRequests, refreshBill]);

  // Safety net while realtime is down.
  useEffect(() => {
    if (state.status !== 'ready' || live) return undefined;
    const id = setInterval(() => { refreshOrders(); refreshRequests(); refreshBill(); }, FALLBACK_POLL_MS);
    return () => clearInterval(id);
  }, [state.status, live, refreshOrders, refreshRequests, refreshBill]);

  const value = useMemo(() => ({
    ...state,
    restaurant: state.session?.restaurant ?? null,
    table: state.session?.table ?? null,
    orders, live, refreshOrders, token, requests, requestHelp, bill, refreshBill,
  }), [state, orders, live, refreshOrders, token, requests, requestHelp, bill, refreshBill]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTableSession() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTableSession must be used inside TableSessionProvider');
  return ctx;
}
