import { motion, useMotionValue } from 'framer-motion';
import StatusDot from '../ui/StatusDot.jsx';
import { STATUS_META } from '../../config/tableStatus.js';
import { cn } from '../../lib/cn.js';

const snap = (v) => Math.min(95, Math.max(5, Math.round(v / 2.5) * 2.5));

/** Table size and shape follow capacity: 2 seats round, 3-4 square, 5+ wide. */
function shapeFor(capacity) {
  if (capacity <= 2) return 'h-14 w-14 rounded-full sm:h-16 sm:w-16';
  if (capacity <= 4) return 'h-16 w-16 rounded-2xl sm:h-20 sm:w-20';
  return 'h-16 w-24 rounded-2xl sm:h-20 sm:w-28';
}

export default function TableNode({ table, selected, arrange, containerRef, onSelect, onMove }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const meta = STATUS_META[table.status];

  const handleDragEnd = (_e, info) => {
    const box = containerRef.current.getBoundingClientRect();
    onMove(table.id, snap(table.pos_x + (info.offset.x / box.width) * 100), snap(table.pos_y + (info.offset.y / box.height) * 100));
    x.set(0);
    y.set(0);
  };

  return (
    <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${table.pos_x}%`, top: `${table.pos_y}%`, zIndex: selected ? 20 : 1 }}>
      <motion.button
        type="button"
        style={{ x, y }}
        drag={arrange}
        dragMomentum={false}
        dragElastic={0}
        dragConstraints={containerRef}
        onDragEnd={handleDragEnd}
        onClick={() => onSelect(table.id)}
        whileHover={{ scale: 1.05 }}
        aria-pressed={selected}
        aria-label={`Table ${table.number}, ${table.capacity} seats, ${meta.label}`}
        className={cn(
          'relative flex flex-col items-center justify-center border-2 bg-coal-700 transition-shadow',
          shapeFor(table.capacity), meta.border,
          selected && 'shadow-glow ring-2 ring-ember-400/70 ring-offset-2 ring-offset-coal-800',
          arrange && 'cursor-grab active:cursor-grabbing'
        )}
      >
        <span className="font-display text-xl font-bold leading-none text-cream sm:text-2xl">{table.number}</span>
        <span className="mt-0.5 text-[10px] font-medium text-coal-300">{table.capacity} seats</span>
        <StatusDot status={table.status} live={meta.live} className="absolute right-1.5 top-1.5" />
        {table.active_orders > 0 && (
          <span className="absolute -bottom-2 rounded-full bg-ember-500 px-2 py-0.5 text-[10px] font-bold text-white">
            {table.active_orders} {table.active_orders === 1 ? 'order' : 'orders'}
          </span>
        )}
      </motion.button>
    </div>
  );
}
