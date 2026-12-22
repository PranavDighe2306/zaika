export const STATIONS = [
  { id: 'tandoor', label: 'Tandoor' },
  { id: 'curry', label: 'Curry' },
  { id: 'drinks', label: 'Drinks' },
  { id: 'desserts', label: 'Desserts' },
];

/** Minutes a ticket may wait/cook before it turns amber, then red. */
export const WARN_MIN = 10;
export const LATE_MIN = 20;

export function timerTone(ms) {
  const min = ms / 60000;
  if (min >= LATE_MIN) return { text: 'text-status-bill', ring: 'border-status-bill', label: 'Late' };
  if (min >= WARN_MIN) return { text: 'text-status-ordering', ring: 'border-status-ordering/70', label: 'Slow' };
  return { text: 'text-status-available', ring: 'border-coal-500', label: 'On time' };
}

export function formatTimer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * One ticket = the lines of one order that belong to one station.
 * Its state comes from those lines: any cooking -> preparing, all done -> ready, otherwise new.
 */
export function buildTickets(orders) {
  const tickets = [];
  orders.forEach((o) => {
    const byStation = {};
    o.items.forEach((i) => { (byStation[i.station] ??= []).push(i); });
    Object.entries(byStation).forEach(([station, items]) => {
      const ready = items.every((i) => i.kitchen_status === 'ready');
      const cooking = items.some((i) => i.kitchen_status === 'preparing');
      const started = items.map((i) => i.started_at).filter(Boolean).sort()[0] ?? null;
      const readyAt = ready ? items.map((i) => i.ready_at).filter(Boolean).sort().pop() ?? null : null;
      tickets.push({
        key: `${o.id}:${station}`, order: o, station, items,
        state: ready ? 'ready' : cooking ? 'preparing' : 'new',
        startedAt: started, readyAt,
      });
    });
  });
  return tickets;
}
