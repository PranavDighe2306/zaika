import { useRef } from 'react';
import { DoorOpen, LayoutGrid, Plus } from 'lucide-react';
import TableNode from './TableNode.jsx';

export default function FloorMap({ tables, selectedId, onSelect, arrange, onMove, onAdd }) {
  const ref = useRef(null);

  return (
    <div
      ref={ref}
      className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-coal-600 bg-coal-800 sm:aspect-[4/3] [background-image:radial-gradient(rgba(255,255,255,.07)_1px,transparent_1px)] [background-size:22px_22px]"
    >
      <div className="absolute inset-x-0 top-0 flex h-9 items-center justify-center border-b border-coal-600 bg-coal-700/80 text-xs font-medium text-coal-300">
        Kitchen pass
      </div>
      <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-xs font-medium text-coal-400">
        <DoorOpen size={14} /> Entrance
      </div>

      {tables.length === 0 ? (
        <div className="absolute inset-0 grid place-items-center text-center">
          <div>
            <LayoutGrid className="mx-auto mb-3 text-coal-400" size={32} />
            <p className="font-display text-lg font-bold text-cream">No tables on the floor</p>
            <p className="mt-1 text-sm text-coal-300">Add your first table to generate its QR code.</p>
            <button className="btn btn-primary mt-4" onClick={onAdd}><Plus size={16} /> Add table</button>
          </div>
        </div>
      ) : (
        tables.map((t) => (
          <TableNode key={t.id} table={t} selected={t.id === selectedId} arrange={arrange} containerRef={ref} onSelect={onSelect} onMove={onMove} />
        ))
      )}
    </div>
  );
}
