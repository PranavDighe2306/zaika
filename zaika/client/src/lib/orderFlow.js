/** Staff-side order flow. The database (guard_order_update / guard_order_cancel) is what enforces it. */
export const FLOW = {
  pending:   { next: 'accepted',  action: 'Accept order' },
  accepted:  { next: 'preparing', action: 'Start preparing' },
  preparing: { next: 'ready',     action: 'Mark ready' },
  ready:     { next: 'served',    action: 'Mark served' },
  served:    { next: 'completed', action: 'Complete' },
};

export const STATUS_LABEL = {
  pending: 'Pending', accepted: 'Accepted', preparing: 'Preparing', ready: 'Ready',
  served: 'Served', completed: 'Completed', cancelled: 'Cancelled',
};

export const STATUS_TONE = {
  pending: 'bg-status-ordering/15 text-status-ordering',
  accepted: 'bg-status-occupied/15 text-status-occupied',
  preparing: 'bg-ember-500/15 text-ember-300',
  ready: 'bg-status-available/15 text-status-available',
  served: 'bg-coal-500 text-coal-200',
  completed: 'bg-coal-600 text-coal-300',
  cancelled: 'bg-status-bill/15 text-status-bill',
};

export const ACTIVE = ['pending', 'accepted', 'preparing', 'ready'];

/** Mirrors the database rule: waiters can't cancel once cooking has started. */
export function canCancel(role, status) {
  if (['pending', 'accepted'].includes(status)) return true;
  return status === 'preparing' && ['admin', 'manager'].includes(role);
}

export function ago(iso, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h ${m % 60} min ago` : `${Math.floor(h / 24)} d ago`;
}

export function friendlyDbError(error) {
  if (error.code === 'P0001') return new Error(error.message);
  if (error.code === '42501') return new Error('You do not have permission to do that.');
  return new Error('Could not save your change. Check your connection and try again.');
}
