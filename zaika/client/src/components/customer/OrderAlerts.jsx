import { useEffect, useRef, useState } from 'react';
import { playChime } from '../../hooks/chime.js';

const MESSAGES = {
  accepted: '👨‍🍳 Order accepted', preparing: '🍳 Your food is being prepared', ready: '🛎️ Your order is ready',
  served: '🍽️ Served. Enjoy your meal!', cancelled: '⚠️ An order was cancelled. Please ask a waiter.',
};

/** A banner, chime and vibration when an order changes, on any customer screen (games included). */
export default function OrderAlerts({ orders }) {
  const last = useRef(new Map());
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    for (const o of orders) {
      const before = last.current.get(o.id);
      if (before && before !== o.status && MESSAGES[o.status]) {
        setAlert(`${MESSAGES[o.status]} (order #${o.order_number})`);
        playChime();
        navigator.vibrate?.(200);
      }
      last.current.set(o.id, o.status);
    }
  }, [orders]);

  useEffect(() => {
    if (!alert) return undefined;
    const timer = setTimeout(() => setAlert(null), 8000);
    return () => clearTimeout(timer);
  }, [alert]);

  return alert && (
    <button type="button" role="status" onClick={() => setAlert(null)} className="fixed inset-x-3 top-3 z-[60] mx-auto max-w-md rounded-2xl bg-leaf px-4 py-3 text-center font-semibold text-white shadow-2xl">{alert}</button>
  );
}
