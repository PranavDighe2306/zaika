import { supabase } from '../../lib/supabaseClient.js';
import { useEffect, useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { STATUS_META, STATUS_ORDER } from '../../config/tableStatus.js';

/** Returns { field: message } for every invalid field. Empty object means valid. */
export function validateTable({ number, capacity }, others) {
  const errors = {};
  const n = Number(number);
  const c = Number(capacity);
  if (number === '' || !Number.isInteger(n) || n < 1 || n > 999) errors.number = 'Enter a whole number from 1 to 999.';
  else if (others.some((t) => t.number === n)) errors.number = `Table ${n} already exists.`;
  if (capacity === '' || !Number.isInteger(c) || c < 1 || c > 20) errors.capacity = 'Enter a whole number from 1 to 20.';
  return errors;
}

function Form({ table, tables, area, onSubmit, onClose }) {
  const editing = Boolean(table);
  const [values, setValues] = useState({
    number: table?.number ?? Math.max(0, ...tables.map((t) => t.number)) + 1,
    capacity: table?.capacity ?? 4,
    status: table?.status ?? 'available',
    assigned_staff_id: table?.assigned_staff_id ?? '',
    area: table?.area ?? area ?? 'Ground floor',
  });
  const [errors, setErrors] = useState({});
  const [waiters, setWaiters] = useState([]);
  useEffect(() => {
    supabase.from('staff').select('id, role, profiles(full_name)').eq('is_active', true).in('role', ['waiter', 'kitchen'])
      .then(({ data }) => Array.isArray(data) && setWaiters(data));
  }, []);
  const tablesOf = (id) => tables.filter((t) => t.assigned_staff_id === id && t.id !== table?.id).length;
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  const submit = (e) => {
    e.preventDefault();
    const found = validateTable(values, tables.filter((t) => t.id !== table?.id));
    const areaName = values.area.trim();
    if (!areaName || areaName.length > 30) found.area = 'Enter a floor or area name, up to 30 letters.';
    setErrors(found);
    if (Object.keys(found).length === 0) {
      onSubmit({ number: Number(values.number), capacity: Number(values.capacity), status: values.status, area: areaName, assigned_staff_id: values.assigned_staff_id || null });
    }
  };

  const field = (id, label, input, error) => (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-coal-200">{label}</label>
      {input}
      {error && <p className="mt-1 text-xs text-status-bill" role="alert">{error}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {field('t-area', 'Floor or area',
        <>
          <input id="t-area" list="t-areas" maxLength={30} placeholder="First floor, Terrace…" className="input-dark" value={values.area} onChange={set('area')} aria-invalid={Boolean(errors.area)} />
          <datalist id="t-areas">{[...new Set(['Ground floor', 'First floor', 'Terrace', ...tables.map((t) => t.area)])].map((a) => <option key={a} value={a} />)}</datalist>
        </>, errors.area)}
      {field('t-waiter', 'Assigned waiter',
        <select id="t-waiter" className="input-dark" value={values.assigned_staff_id} onChange={set('assigned_staff_id')}>
          <option value="">Nobody (alerts everyone)</option>
          {waiters.map((w) => <option key={w.id} value={w.id} disabled={tablesOf(w.id) >= 5}>{w.profiles?.full_name ?? 'Staff'} ({tablesOf(w.id)} of 5 tables)</option>)}
        </select>)}
      {field('t-number', 'Table number',
        <input id="t-number" data-autofocus type="number" inputMode="numeric" className="input-dark" value={values.number} onChange={set('number')} aria-invalid={Boolean(errors.number)} />, errors.number)}
      {field('t-cap', 'Seats',
        <input id="t-cap" type="number" inputMode="numeric" className="input-dark" value={values.capacity} onChange={set('capacity')} aria-invalid={Boolean(errors.capacity)} />, errors.capacity)}
      {field('t-status', 'Status',
        <select id="t-status" className="input-dark" value={values.status} onChange={set('status')}>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </select>)}
      <div className="flex justify-end gap-3 pt-2">
        <button type="button" className="btn btn-ghost-dark" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary">{editing ? 'Save changes' : 'Add table'}</button>
      </div>
    </form>
  );
}

export default function TableFormModal({ open, table, tables, area, onSubmit, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title={table ? `Edit table ${table.number}` : 'Add table'}>
      <Form key={table?.id ?? 'new'} table={table} tables={tables} area={area} onSubmit={onSubmit} onClose={onClose} />
    </Modal>
  );
}
