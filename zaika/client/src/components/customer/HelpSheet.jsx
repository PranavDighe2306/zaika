import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Check, Droplets, Loader2, Receipt, Sparkles, UserRound, X } from 'lucide-react';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { cn } from '../../lib/cn.js';

const OPTIONS = [
  { type: 'waiter', label: 'Call waiter', hint: 'Someone will come to your table', icon: UserRound },
  { type: 'water', label: 'Water', hint: 'A fresh bottle or glasses', icon: Droplets },
  { type: 'napkins', label: 'Napkins', hint: 'Extra napkins or cutlery', icon: Sparkles },
  { type: 'bill', label: 'Request bill', hint: 'We’ll bring the bill to the table', icon: Receipt },
];
const WORDS = { waiter: 'Waiter is on the way', water: 'Water is on the way', napkins: 'Napkins are on the way', bill: 'Bill is on the way' };

/** Bell button for the guest header plus the bottom sheet it opens. */
export default function HelpSheet() {
  const { requests, requestHelp, table } = useTableSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const statusOf = (type) => requests.find((r) => r.type === type)?.status ?? null;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  async function ask(type, label) {
    setBusy(type);
    try { await requestHelp(type); toast.success(`${label} requested for Table ${table.number}`); }
    catch (e) { toast.error(e.message); }
    finally { setBusy(null); }
  }

  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Need help? Call the waiter"
        className="relative grid h-10 w-10 place-items-center rounded-xl border border-cream-line bg-cream-card text-ink hover:bg-cream-deep">
        <BellRing size={19} />
        {requests.length > 0 && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-ember-500 ring-2 ring-cream" />}
      </button>

      {/* Portal: the sticky header's backdrop-blur would otherwise become the containing block for this fixed overlay. */}
      {createPortal(<AnimatePresence>
        {open && (
          <div className="theme-customer fixed inset-0 z-50 flex items-end justify-center !bg-transparent">
            <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.div
              role="dialog" aria-modal="true" aria-label="Request help"
              className="relative w-full max-w-lg rounded-t-3xl bg-cream-card p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-paper"
              initial={{ y: 60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 60, opacity: 0 }} transition={{ duration: 0.2 }}
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-ink">How can we help?</h2>
                <button onClick={() => setOpen(false)} aria-label="Close" className="text-ink-faint hover:text-ink"><X size={20} /></button>
              </div>
              <ul className="space-y-2.5">
                {OPTIONS.map(({ type, label, hint, icon: Icon }) => {
                  const status = statusOf(type);
                  return (
                    <li key={type}>
                      <button
                        onClick={() => ask(type, label)} disabled={Boolean(status) || busy !== null}
                        className={cn('flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors',
                          status ? 'border-status-available/40 bg-status-available/10' : 'border-cream-line bg-cream hover:bg-cream-deep')}
                      >
                        <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', status ? 'bg-status-available/20 text-status-available' : 'bg-ember-500/15 text-ember-600')}>
                          {busy === type ? <Loader2 size={18} className="animate-spin" /> : status ? <Check size={18} /> : <Icon size={18} />}
                        </span>
                        <span>
                          <span className="block font-semibold text-ink">{label}</span>
                          <span className="block text-xs text-ink-soft">
                            {status === 'acknowledged' ? WORDS[type] : status === 'open' ? 'Requested. A team member will be right with you.' : hint}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          </div>
        )}
      </AnimatePresence>, document.body)}
    </>
  );
}
