import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal.jsx';
import { validateItem } from '../../lib/menuValidation.js';
import { validateImage, uploadMenuImage, removeMenuImage } from '../../lib/menuImages.js';

const STATIONS = [['tandoor', 'Tandoor'], ['curry', 'Curry'], ['drinks', 'Drinks'], ['desserts', 'Desserts']];

function Form({ item, categories, restaurantId, defaultCategory, onSave, onClose }) {
  const [v, setV] = useState({
    name: item?.name ?? '', description: item?.description ?? '', price: item?.price ?? '',
    category_id: item?.category_id ?? defaultCategory ?? categories[0]?.id ?? '',
    is_veg: item?.is_veg ?? true, is_available: item?.is_available ?? true,
    name_mr: item?.name_mr ?? '', is_special: item?.is_special ?? false,
    station: item?.station ?? 'curry', image_url: item?.image_url ?? null,
  });
  const [file, setFile] = useState(null);            // newly chosen, not yet uploaded
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const problem = validateImage(f);
    setErrors((x) => ({ ...x, image: problem ?? undefined }));
    if (!problem) setFile(f);
  };

  async function submit(e) {
    e.preventDefault();
    const found = validateItem(v);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    let uploaded = null;
    try {
      let image_url = v.image_url;
      if (file) { uploaded = await uploadMenuImage(restaurantId, file); image_url = uploaded; }
      await onSave({ ...v, image_url });
      // Only after the dish is saved do we discard the photo it replaced.
      if (item?.image_url && item.image_url !== image_url) removeMenuImage(item.image_url);
    } catch (err) {
      if (uploaded) removeMenuImage(uploaded);       // don't leave an orphan if the save failed
      setErrors({ form: err.message });
      setSaving(false);
    }
  }

  const shown = preview ?? v.image_url;
  const label = 'mb-1.5 block text-sm font-medium text-coal-200';
  const err = (k) => errors[k] && <p className="mt-1 text-xs text-status-bill" role="alert">{errors[k]}</p>;

  return (
    <form onSubmit={submit} noValidate className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
      <div>
        <label className={label}>Photo <span className="font-normal text-coal-300">(JPG, PNG or WebP, up to 2 MB)</span></label>
        <div className="flex items-center gap-4">
          <div className="grid h-20 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-coal-500 bg-coal-800">
            {shown ? <img src={shown} alt="Dish preview" className="h-full w-full object-cover" /> : <ImagePlus className="text-coal-400" />}
          </div>
          <div className="flex flex-col items-start gap-2">
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={pick} aria-label="Choose dish photo" />
            <button type="button" className="btn btn-ghost-dark !py-1.5 text-sm" onClick={() => fileInput.current?.click()}>{shown ? 'Replace photo' : 'Upload photo'}</button>
            {shown && (
              <button type="button" className="flex items-center gap-1 text-xs text-coal-300 hover:text-status-bill"
                onClick={() => { setFile(null); setV((x) => ({ ...x, image_url: null })); }}>
                <Trash2 size={13} /> Remove photo
              </button>
            )}
          </div>
        </div>
        {err('image')}
      </div>

      <div>
        <label htmlFor="m-name" className={label}>Name</label>
        <input id="m-name" data-autofocus className="input-dark" value={v.name} onChange={set('name')} maxLength={100} aria-invalid={Boolean(errors.name)} />
        {err('name')}
      </div>
      <div>
        <label htmlFor="m-name-mr" className={label}>Marathi name <span className="font-normal text-coal-300">(optional)</span></label>
        <input id="m-name-mr" lang="mr" className="input-dark" value={v.name_mr} onChange={set('name_mr')} maxLength={100} />
      </div>
      <div>
        <label htmlFor="m-desc" className={label}>Description</label>
        <textarea id="m-desc" rows={3} className="input-dark resize-none" value={v.description} onChange={set('description')} maxLength={500} />
        {err('description')}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="m-price" className={label}>Price (₹)</label>
          <input id="m-price" type="number" inputMode="decimal" min="0" step="0.01" className="input-dark" value={v.price} onChange={set('price')} aria-invalid={Boolean(errors.price)} />
          {err('price')}
        </div>
        <div>
          <label htmlFor="m-cat" className={label}>Category</label>
          <select id="m-cat" className="input-dark" value={v.category_id} onChange={set('category_id')}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {err('category_id')}
        </div>
      </div>
      <div>
        <label htmlFor="m-station" className={label}>Kitchen station</label>
        <select id="m-station" className="input-dark" value={v.station} onChange={set('station')}>
          {STATIONS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      <div className="flex gap-6 text-sm text-coal-200">
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.is_veg} onChange={set('is_veg')} /> Vegetarian</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.is_available} onChange={set('is_available')} /> Available</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={v.is_special} onChange={set('is_special')} /> Today’s special</label>
      </div>

      {errors.form && <p role="alert" className="text-sm text-status-bill">{errors.form}</p>}
      <div className="flex justify-end gap-3 pt-1">
        <button type="button" className="btn btn-ghost-dark" onClick={onClose} disabled={saving}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? <><Loader2 size={16} className="animate-spin" /> Saving…</> : item ? 'Save changes' : 'Add dish'}
        </button>
      </div>
    </form>
  );
}

/** `item` null = add. The inner form remounts per open so its fields always start fresh. */
export default function ItemFormModal({ open, item, ...rest }) {
  return (
    <Modal open={open} onClose={rest.onClose} title={item ? 'Edit dish' : 'Add dish'}>
      {open && <Form key={item?.id ?? 'new'} item={item} {...rest} />}
    </Modal>
  );
}
