import { Wifi, WifiOff } from 'lucide-react';
import { cn } from '../../lib/cn.js';

export default function LiveBadge({ live }) {
  return (
    <span className={cn('flex items-center gap-1.5 text-xs font-semibold', live ? 'text-status-available' : 'text-coal-300')} role="status">
      {live ? <><Wifi size={14} /> Live</> : <><WifiOff size={14} /> Reconnecting · refreshing every 20 s</>}
    </span>
  );
}
