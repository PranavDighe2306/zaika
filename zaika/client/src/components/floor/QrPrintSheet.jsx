import { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { qrDataUrl } from '../../lib/qr.js';

/** Full-screen printable sheet. The print CSS in index.css hides everything except `.print-area`. */
export default function QrPrintSheet({ tables, restaurantName, onClose }) {
  const [images, setImages] = useState({});

  useEffect(() => {
    let cancelled = false;
    Promise.all(tables.map(async (t) => [t.id, await qrDataUrl(t.qr_token, 600)]))
      .then((pairs) => !cancelled && setImages(Object.fromEntries(pairs)));
    return () => { cancelled = true; };
  }, [tables]);

  const ready = tables.every((t) => images[t.id]);

  return (
    <div className="print-area fixed inset-0 z-50 overflow-auto bg-white p-6 text-ink">
      <div className="no-print mx-auto mb-6 flex max-w-5xl items-center justify-between">
        <p className="font-display text-xl font-bold">{tables.length === 1 ? `Table ${tables[0].number} QR code` : `${tables.length} table QR codes`}</p>
        <div className="flex gap-2">
          <button className="btn btn-primary" onClick={() => window.print()} disabled={!ready}><Printer size={16} /> Print</button>
          <button className="btn btn-ghost-light" onClick={onClose}><X size={16} /> Close</button>
        </div>
      </div>

      <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {tables.map((t) => (
          <div key={t.id} className="break-inside-avoid rounded-3xl border-2 border-ink p-6 text-center">
            <p className="font-display text-lg font-bold text-ember-600">{restaurantName}</p>
            <p className="font-display text-5xl font-bold">Table {t.number}</p>
            {images[t.id] ? <img src={images[t.id]} alt={`QR code for table ${t.number}`} className="mx-auto my-3 w-full max-w-56" />
              : <div className="mx-auto my-3 aspect-square w-full max-w-56 animate-pulse rounded-xl bg-cream-deep" />}
            <p className="text-sm font-semibold">Scan to view the menu and order</p>
          </div>
        ))}
      </div>
    </div>
  );
}
