import { useMemo, useState } from 'react';
import { Loader2, Pencil, Plus, Search, SearchX, Tags, Trash2, UtensilsCrossed, X } from 'lucide-react';
import { useMenuAdmin } from '../../hooks/useMenuAdmin.js';
import { useToast } from '../../context/ToastContext.jsx';
import { formatPaise, rupeesToPaise } from '../../lib/money.js';
import { cn } from '../../lib/cn.js';
import DishImage from '../../components/customer/DishImage.jsx';
import VegMark from '../../components/customer/VegMark.jsx';
import ItemFormModal from '../../components/menu/ItemFormModal.jsx';
import CategoryManager from '../../components/menu/CategoryManager.jsx';
import ConfirmDialog from '../../components/ui/ConfirmDialog.jsx';

function Toggle({ on, onChange, label }) {
  return (
    <button
      role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      className={cn('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-status-available' : 'bg-coal-500')}
    >
      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all', on ? 'left-[1.375rem]' : 'left-0.5')} />
    </button>
  );
}

export default function MenuAdminPage() {
  const menu = useMenuAdmin();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const [availability, setAvailability] = useState('all');   // all | available | unavailable
  const [editor, setEditor] = useState({ open: false, item: null });
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [toDelete, setToDelete] = useState(null);

  const catName = useMemo(() => Object.fromEntries(menu.categories.map((c) => [c.id, c.name])), [menu.categories]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.items.filter((i) =>
      (categoryId === 'all' || i.category_id === categoryId) &&
      (availability === 'all' || (availability === 'available') === i.is_available) &&
      (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q)));
  }, [menu.items, query, categoryId, availability]);

  const attempt = async (fn, ok) => {
    try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(e.message); }
  };

  const save = async (values) => {
    await menu.saveItem(editor.item?.id ?? null, values);       // errors surface inside the form
    toast.success(editor.item ? 'Dish updated' : 'Dish added');
    setEditor({ open: false, item: null });
  };

  if (menu.loading) return <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-ember-500" aria-label="Loading menu" /></div>;
  if (menu.error && menu.items.length === 0 && menu.categories.length === 0) {
    return (
      <div className="py-24 text-center text-coal-200">
        <p>{menu.error}</p>
        <button className="btn btn-ghost-dark mt-4" onClick={menu.reload}>Try again</button>
      </div>
    );
  }

  const chips = [{ id: 'all', name: 'All' }, ...menu.categories];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-cream">Menu</h1>
          <p className="text-sm text-coal-300">{menu.items.length} dishes · {menu.categories.length} categories</p>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost-dark" onClick={() => setCategoriesOpen(true)}><Tags size={16} /> Categories</button>
          <button
            className="btn btn-primary-glow" disabled={menu.categories.length === 0}
            title={menu.categories.length === 0 ? 'Create a category first' : undefined}
            onClick={() => setEditor({ open: true, item: null })}
          ><Plus size={16} /> Add dish</button>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-coal-300" />
          <input type="search" className="input-dark !pl-10 !pr-10" placeholder="Search dishes" aria-label="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-coal-300 hover:text-cream"><X size={18} /></button>}
        </div>
        <select className="input-dark sm:w-44" value={availability} onChange={(e) => setAvailability(e.target.value)} aria-label="Filter by availability">
          <option value="all">All availability</option>
          <option value="available">Available</option>
          <option value="unavailable">Unavailable</option>
        </select>
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="tablist" aria-label="Categories">
        {chips.map((c) => (
          <button
            key={c.id} role="tab" aria-selected={categoryId === c.id} onClick={() => setCategoryId(c.id)}
            className={cn('shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors',
              categoryId === c.id ? 'border-ember-500 bg-ember-500 text-white' : 'border-coal-500 bg-coal-700 text-coal-200 hover:bg-coal-600')}
          >{c.name}</button>
        ))}
      </div>

      {menu.items.length === 0 ? (
        <div className="mt-16 text-center text-coal-200">
          <UtensilsCrossed className="mx-auto mb-3 text-coal-400" size={34} />
          <p className="font-display text-xl font-bold text-cream">Your menu is empty</p>
          <p className="mt-1 text-sm">{menu.categories.length === 0 ? 'Start by creating a category, then add dishes.' : 'Add your first dish.'}</p>
          <button className="btn btn-primary mt-5" onClick={() => (menu.categories.length ? setEditor({ open: true, item: null }) : setCategoriesOpen(true))}>
            {menu.categories.length ? 'Add dish' : 'Create category'}
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-16 text-center text-coal-200">
          <SearchX className="mx-auto mb-3 text-coal-400" size={32} />
          <p className="font-semibold text-cream">No dishes match your filters</p>
          <button className="btn btn-ghost-dark mt-4" onClick={() => { setQuery(''); setCategoryId('all'); setAvailability('all'); }}>Clear filters</button>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 lg:grid-cols-2">
          {visible.map((i) => (
            <li key={i.id} className={cn('flex gap-3 rounded-2xl border border-coal-500 bg-coal-700 p-3', !i.is_available && 'opacity-70')}>
              <DishImage item={i} className="h-20 w-24 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <VegMark veg={i.is_veg} />
                  <p className="truncate font-semibold text-cream">{i.name}</p>
                </div>
                <p className="text-xs text-coal-300">{catName[i.category_id]} · {i.station}</p>
                <p className="mt-1 font-semibold text-ember-400 tabular-nums">{formatPaise(rupeesToPaise(i.price))}</p>
              </div>
              <div className="flex flex-col items-end justify-between">
                <Toggle on={i.is_available} label={`${i.name} available`}
                  onChange={(v) => attempt(() => menu.setAvailable(i.id, v), v ? `${i.name} is available` : `${i.name} marked unavailable`)} />
                <div className="flex gap-3 text-coal-300">
                  <button onClick={() => setEditor({ open: true, item: i })} aria-label={`Edit ${i.name}`} className="hover:text-cream"><Pencil size={16} /></button>
                  <button onClick={() => setToDelete(i)} aria-label={`Delete ${i.name}`} className="hover:text-status-bill"><Trash2 size={16} /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ItemFormModal
        open={editor.open} item={editor.item} categories={menu.categories} restaurantId={menu.rid}
        defaultCategory={categoryId !== 'all' ? categoryId : undefined}
        onSave={save} onClose={() => setEditor({ open: false, item: null })}
      />
      <CategoryManager
        open={categoriesOpen} onClose={() => setCategoriesOpen(false)} categories={menu.categories} items={menu.items}
        onAdd={menu.addCategory} onRename={menu.renameCategory} onDelete={menu.deleteCategory}
      />
      <ConfirmDialog
        open={Boolean(toDelete)} title="Delete dish?" confirmLabel="Delete"
        message={`“${toDelete?.name}” will be removed from the menu. Past orders keep their record of it.`}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => { const d = toDelete; setToDelete(null); await attempt(() => menu.deleteItem(d), 'Dish deleted'); }}
      />
    </div>
  );
}
