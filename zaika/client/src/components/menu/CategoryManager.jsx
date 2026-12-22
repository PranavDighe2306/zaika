import { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { validateCategory } from '../../lib/menuValidation.js';
import { useToast } from '../../context/ToastContext.jsx';

export default function CategoryManager({ open, onClose, categories, items, onAdd, onRename, onDelete }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);   // { id, name }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const countOf = (id) => items.filter((i) => i.category_id === id).length;

  async function run(fn, okMessage) {
    setBusy(true);
    try { await fn(); toast.success(okMessage); setError(null); return true; }
    catch (e) { setError(e.message); return false; }
    finally { setBusy(false); }
  }

  async function add(e) {
    e.preventDefault();
    const problem = validateCategory(name, categories);
    if (problem) return setError(problem);
    if (await run(() => onAdd(name), 'Category added')) setName('');
  }
  async function saveRename() {
    const problem = validateCategory(editing.name, categories, editing.id);
    if (problem) return setError(problem);
    if (await run(() => onRename(editing.id, editing.name), 'Category renamed')) setEditing(null);
  }

  return (
    <Modal open={open} onClose={onClose} title="Categories">
      <form onSubmit={add} className="flex gap-2" noValidate>
        <input data-autofocus className="input-dark" placeholder="New category" value={name} maxLength={60}
          onChange={(e) => { setName(e.target.value); setError(null); }} aria-label="New category name" />
        <button className="btn btn-primary shrink-0" disabled={busy}>Add</button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-status-bill">{error}</p>}

      <ul className="mt-4 max-h-[50vh] divide-y divide-coal-500 overflow-y-auto">
        {categories.length === 0 && <li className="py-6 text-center text-sm text-coal-300">No categories yet. Add your first above.</li>}
        {categories.map((c) => (
          <li key={c.id} className="flex items-center gap-2 py-2.5">
            {editing?.id === c.id ? (
              <>
                <input className="input-dark !py-1.5" value={editing.name} maxLength={60} autoFocus aria-label={`Rename ${c.name}`}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && saveRename()} />
                <button onClick={saveRename} disabled={busy} aria-label="Save name" className="text-status-available"><Check size={18} /></button>
                <button onClick={() => { setEditing(null); setError(null); }} aria-label="Cancel rename" className="text-coal-300"><X size={18} /></button>
              </>
            ) : (
              <>
                <span className="flex-1 text-cream">{c.name} <span className="text-xs text-coal-300">· {countOf(c.id)} dishes</span></span>
                <button onClick={() => setEditing({ id: c.id, name: c.name })} aria-label={`Rename ${c.name}`} className="text-coal-300 hover:text-cream"><Pencil size={16} /></button>
                <button
                  onClick={() => run(() => onDelete(c.id), 'Category deleted')} disabled={busy || countOf(c.id) > 0}
                  title={countOf(c.id) > 0 ? 'Move or delete its dishes first' : 'Delete category'}
                  aria-label={`Delete ${c.name}`} className="text-coal-300 hover:text-status-bill disabled:opacity-30 disabled:hover:text-coal-300"
                ><Trash2 size={16} /></button>
              </>
            )}
          </li>
        ))}
      </ul>
    </Modal>
  );
}
