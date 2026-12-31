import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../../context/CartContext.jsx';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { useMenu } from '../../hooks/useMenu.js';
import { supabase } from '../../lib/supabaseClient.js';
import DishCard from './DishCard.jsx';

/** Pop-up suggesting extras after an order. Each heading is shown only when the data backs it up. */
export default function AddMore({ onClose }) {
  const { token } = useParams();
  const { restaurant } = useTableSession();
  const { count } = useCart();
  const { categories, items } = useMenu(restaurant.id);
  const [ids, setIds] = useState({ paired: [], popular: [] });

  useEffect(() => {
    const read = (fn) => supabase.rpc(fn, { p_token: token }).then(({ data }) => (Array.isArray(data) ? data : []), () => []);
    Promise.all([read('paired_dishes'), read('popular_dishes')]).then(([paired, popular]) => setIds({ paired, popular }));
  }, [token]);

  const shown = new Set();
  const pick = (list) => list.filter((i) => i && i.is_available && !shown.has(i.id)).slice(0, 3).map((i) => { shown.add(i.id); return i; });
  const byId = (list) => list.map((id) => items.find((i) => i.id === id));
  const sweetCategories = new Set(categories.filter((c) => /dessert|sweet|mithai/i.test(c.name)).map((c) => c.id));
  const groups = [
    ['🤝 Usually ordered together', pick(byId(ids.paired))],
    ['🔥 Popular here', pick(byId(ids.popular))],
    ['🍨 Try something sweet', pick(items.filter((i) => sweetCategories.has(i.category_id)))],
  ].filter(([, list]) => list.length);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/55" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Add something more" onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-cream p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-ink">Add something more?</h2>
          <button type="button" className="btn btn-ghost-light !py-1.5" onClick={onClose}>No thanks</button>
        </div>
        {groups.map(([title, list]) => (
          <section key={title} className="mt-4">
            <h3 className="mb-2 font-display text-lg font-bold text-ink">{title}</h3>
            <div className="space-y-3">{list.map((i) => <DishCard key={i.id} item={i} />)}</div>
          </section>
        ))}
        <div className="mt-5 flex gap-2">
          <Link to={`/t/${token}`} className="btn btn-ghost-light flex-1">Full menu</Link>
          {count > 0 && <Link to={`/t/${token}/cart`} className="btn btn-primary flex-1">View cart ({count})</Link>}
        </div>
      </div>
    </div>
  );
}
