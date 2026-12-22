import { cn } from '../../lib/cn.js';

const COLORS = {
  available: 'bg-status-available',
  occupied: 'bg-status-occupied',
  ordering: 'bg-status-ordering',
  bill: 'bg-status-bill',
  cleaning: 'bg-status-cleaning',
};

/** Animated status indicator. `live` adds an expanding ring for states needing attention. */
export default function StatusDot({ status = 'available', live = false, className }) {
  const color = COLORS[status] ?? COLORS.available;
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5', className)} aria-hidden="true">
      {live && <span className={cn('absolute inset-0 rounded-full animate-pulse-ring', color)} />}
      <span className={cn('relative h-2.5 w-2.5 rounded-full', color)} />
    </span>
  );
}
