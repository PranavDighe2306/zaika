import { useEffect, useState } from 'react';
import { Copy, Download, MousePointerClick, Pencil, Printer, RefreshCw, Trash2 } from 'lucide-react';
import StatusDot from '../ui/StatusDot.jsx';
import { STATUS_META, STATUS_ORDER } from '../../config/tableStatus.js';
import { qrDataUrl, tableUrl } from '../../lib/qr.js';

export default function TableDetail({ table, onStatus, onEdit, onDelete, onRegenerate, onPrint, onDownload, onCopy }) {
  const [qr, setQr] = useState('');
  const [qrError, setQrError] = useState(false);

  useEffect(() => {
    if (!table) return undefined;
    let cancelled = false;
    setQr('');
    setQrError(false);
    qrDataUrl(table.qr_token, 400).then((u) => !cancelled && setQr(u)).catch(() => !cancelled && setQrError(true));
    return () => { cancelled = true; };
  }, [table?.qr_token]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!table) {
    return (
      <div className="card-dark grid min-h-64 place-items-center p-8 text-center text-coal-300">
        <div>
          <MousePointerClick className="mx-auto mb-3 text-coal-400" size={28} />
          <p className="font-semibold text-cream">Select a table</p>
          <p className="mt-1 text-sm">See its status, QR code and actions.</p>
        </div>
      </div>
    );
  }

  const meta = STATUS_META[table.status];

  return (
    <div className="card-dark space-y-5 p-5">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-cream">Table {table.number}</h2>
          <p className="mt-0.5 flex items-center gap-2 text-sm text-coal-300">
            <StatusDot status={table.status} live={meta.live} /> {meta.label} · {table.capacity} seats · {table.active_orders} active
          </p>
        </div>
        <div className="flex gap-1.5">
          <button className="btn btn-ghost-dark !p-2" onClick={onEdit} aria-label="Edit table"><Pencil size={16} /></button>
          <button className="btn btn-ghost-dark !p-2 hover:!text-status-bill" onClick={onDelete} aria-label="Delete table"><Trash2 size={16} /></button>
        </div>
      </div>

      <div>
        <label htmlFor="detail-status" className="mb-1.5 block text-sm font-medium text-coal-200">Status</label>
        <select id="detail-status" className="input-dark" value={table.status} onChange={(e) => onStatus(e.target.value)}>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </select>
      </div>

      <div className="rounded-2xl bg-white p-3">
        <div className="mx-auto grid aspect-square w-full max-w-52 place-items-center">
          {qr ? <img src={qr} alt={`QR code for table ${table.number}`} className="h-full w-full" />
            : <p className="text-xs text-ink-faint">{qrError ? 'Could not generate QR code' : 'Generating…'}</p>}
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-coal-500 bg-coal-800 px-3 py-2">
        <p className="min-w-0 flex-1 truncate font-mono text-xs text-coal-300">{tableUrl(table.qr_token)}</p>
        <button onClick={onCopy} aria-label="Copy link" className="text-coal-300 hover:text-ember-300"><Copy size={16} /></button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-ghost-dark" onClick={onDownload}><Download size={16} /> Download</button>
        <button className="btn btn-ghost-dark" onClick={onPrint}><Printer size={16} /> Print</button>
      </div>
      <button className="btn btn-ghost-dark w-full" onClick={onRegenerate}><RefreshCw size={16} /> Regenerate QR code</button>
    </div>
  );
}
