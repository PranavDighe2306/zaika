/** Table statuses from the spec. `value` matches the database enum added in Phase 4. */
export const STATUS_ORDER = ['available', 'occupied', 'ordering', 'bill', 'cleaning'];

export const STATUS_META = {
  available: { label: 'Available',       border: 'border-status-available/70', text: 'text-status-available', live: false },
  occupied:  { label: 'Occupied',        border: 'border-status-occupied',     text: 'text-status-occupied',  live: false },
  ordering:  { label: 'Ordering',        border: 'border-status-ordering',     text: 'text-status-ordering',  live: true  },
  bill:      { label: 'Bill requested',  border: 'border-status-bill',         text: 'text-status-bill',      live: true  },
  cleaning:  { label: 'Cleaning',        border: 'border-status-cleaning/80',  text: 'text-status-cleaning',  live: false },
};
