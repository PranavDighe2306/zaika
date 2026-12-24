import { useRef, useState } from 'react';
import { Loader2, Move, Plus, Printer, RefreshCw } from 'lucide-react';
import { useTables } from '../../hooks/useTables.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { STATUS_META, STATUS_ORDER } from '../../config/tableStatus.js';
import { downloadTableQr, tableUrl } from '../../lib/qr.js';
import FloorMap from '../../components/floor/FloorMap.jsx';
import TableDetail from '../../components/floor/TableDetail.jsx';
import TableFormModal from '../../components/floor/TableFormModal.jsx';
import QrPrintSheet from '../../components/floor/QrPrintSheet.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';
import StatusDot from '../../components/ui/StatusDot.jsx';
import { cn } from '../../lib/cn.js';

export default function FloorPage() {
  const { membership } = useAuth();
  const { tables, loading, error, reload, addTable, updateTable, removeTable, moveTable, regenerateToken } = useTables();
  const toast = useToast();
  const detailRef = useRef(null);

  const [selectedId, setSelectedId] = useState(null);
  const [arrange, setArrange] = useState(false);
  const [form, setForm] = useState(null);        // { table } | null  (table null = add)
  const [deleting, setDeleting] = useState(null);
  const [regenerating, setRegenerating] = useState(null);
  const [printing, setPrinting] = useState(null);

  const [chosenArea, setChosenArea] = useState(null);
  const areas = [...new Set(tables.map((t) => t.area))];
  const area = areas.includes(chosenArea) ? chosenArea : areas[0];
  const selected = tables.find((t) => t.id === selectedId) ?? null;
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, tables.filter((t) => t.status === s).length]));
  const inUse = counts.occupied + counts.ordering + counts.bill;
  const occupancy = tables.length ? Math.round((inUse / tables.length) * 100) : 0;
  const run = (promise, okMessage) => promise.then(() => okMessage && toast.success(okMessage)).catch((e) => toast.error(e.message));

  const select = (id) => {
    setSelectedId(id);
    if (window.innerWidth < 1024) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };

  const submitForm = async (values) => {
    try {
      if (form.table) {
        await updateTable(form.table.id, values);
        toast.success(`Table ${values.number} updated`);
      } else {
        const created = await addTable(values);
        setSelectedId(created.id);
        setChosenArea(values.area);
        toast.success(`Table ${values.number} added. Drag it into place with Arrange layout.`);
      }
      setForm(null);
    } catch (e) { toast.error(e.message); }
  };

  const confirmDelete = async () => {
    const t = deleting;
    setDeleting(null);
    await run(removeTable(t.id), `Table ${t.number} deleted`);
    if (selectedId === t.id) setSelectedId(null);
  };

  const confirmRegenerate = async () => {
    const t = regenerating;
    setRegenerating(null);
    await run(regenerateToken(t.id), `New QR code created for table ${t.number}`);
  };

  const download = (t) => run(downloadTableQr(t), `QR code for table ${t.number} downloaded`);
  const copy = (t) => run(navigator.clipboard.writeText(tableUrl(t.qr_token)), 'Link copied');

  if (loading) {
    return <div className="grid min-h-64 place-items-center"><Loader2 className="animate-spin text-ember-400" size={28} aria-label="Loading floor" /></div>;
  }
  if (error) {
    return (
      <div className="card-dark mx-auto max-w-md p-8 text-center">
        <p className="font-semibold text-cream">{error}</p>
        <button className="btn btn-primary mt-4" onClick={reload}><RefreshCw size={16} /> Try again</button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Floor & tables</h1>
          <p className="mt-1 text-sm text-coal-300">{tables.length} tables · {occupancy}% in use</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={cn('btn', arrange ? 'btn-primary' : 'btn-ghost-dark')} onClick={() => setArrange((a) => !a)} aria-pressed={arrange}>
            <Move size={16} /> {arrange ? 'Done arranging' : 'Arrange layout'}
          </button>
          <button className="btn btn-ghost-dark" onClick={() => setPrinting(tables)} disabled={tables.length === 0}><Printer size={16} /> Print all QR codes</button>
          <button className="btn btn-ghost-dark" onClick={() => setForm({ table: null, area: '' })}><Plus size={16} /> Add floor or area</button>
          <button className="btn btn-primary-glow" onClick={() => setForm({ table: null, area })}><Plus size={16} /> Add table</button>
        </div>
      </div>

      <ul className="mt-5 flex flex-wrap gap-2" aria-label="Table status summary">
        {STATUS_ORDER.map((s) => (
          <li key={s} className="flex items-center gap-2 rounded-full border border-coal-600 bg-coal-800 px-3 py-1.5 text-xs font-medium text-coal-200">
            <StatusDot status={s} /> {STATUS_META[s].label} <span className="font-bold text-cream">{counts[s]}</span>
          </li>
        ))}
      </ul>

      {areas.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Floors and areas">
          {areas.map((a) => (
            <button key={a} className={cn('btn', a === area ? 'btn-primary' : 'btn-ghost-dark')} aria-pressed={a === area}
              onClick={() => { setChosenArea(a); setSelectedId(null); }}>{a}</button>
          ))}
        </div>
      )}

      {arrange && <p className="mt-4 rounded-xl bg-ember-500/10 px-4 py-2.5 text-sm text-ember-200">Drag tables to where they sit in your restaurant. Positions snap to a grid and save automatically.</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_340px]">
        <FloorMap tables={tables.filter((t) => t.area === area)} selectedId={selectedId} onSelect={select} arrange={arrange}
          onMove={(id, x, y) => run(moveTable(id, x, y))} onAdd={() => setForm({ table: null, area })} />
        <div ref={detailRef} className="scroll-mt-20 lg:sticky lg:top-6 lg:self-start">
          <TableDetail
            table={selected}
            onStatus={(s) => run(updateTable(selected.id, { status: s }), `Table ${selected.number} is now ${STATUS_META[s].label.toLowerCase()}`)}
            onEdit={() => setForm({ table: selected })}
            onDelete={() => setDeleting(selected)}
            onRegenerate={() => setRegenerating(selected)}
            onPrint={() => setPrinting([selected])}
            onDownload={() => download(selected)}
            onCopy={() => copy(selected)}
          />
        </div>
      </div>

      <TableFormModal open={Boolean(form)} table={form?.table ?? null} tables={tables} area={form?.area} onSubmit={submitForm} onClose={() => setForm(null)} />
      <ConfirmDialog open={Boolean(deleting)} title={`Delete table ${deleting?.number}?`} confirmLabel="Delete table"
        message="Its QR code will stop working. Past orders keep their table number. This can't be undone." onConfirm={confirmDelete} onCancel={() => setDeleting(null)} />
      <ConfirmDialog open={Boolean(regenerating)} title={`New QR code for table ${regenerating?.number}?`} confirmLabel="Create new QR code"
        message="The printed QR code on this table will stop working. Print and replace it after this." onConfirm={confirmRegenerate} onCancel={() => setRegenerating(null)} />
      {printing && <QrPrintSheet tables={printing} restaurantName={membership.restaurant?.name ?? ''} onClose={() => setPrinting(null)} />}
    </div>
  );
}
