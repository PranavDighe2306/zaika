import { useEffect, useMemo, useState } from 'react';
import { Loader2, Search, SearchX, UtensilsCrossed, X } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useTableSession } from '../../context/TableSessionContext.jsx';
import { useMenu } from '../../hooks/useMenu.js';
import DishCard from '../../components/customer/DishCard.jsx';
import CartBar from '../../components/customer/CartBar.jsx';
import { supabase } from '../../lib/supabaseClient.js';
import { cn } from '../../lib/cn.js';

const CATEGORY_MR = { Starters: 'स्टार्टर्स', 'Main Course': 'मुख्य जेवण', Breads: 'रोटी आणि नान', Rice: 'भात आणि बिर्याणी', Drinks: 'पेये', Desserts: 'गोड पदार्थ' };

export default function MenuPage() {
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState('all');
  const { restaurant } = useTableSession();
  const { token } = useParams();
  const [mr, setMr] = useState(() => { try { return localStorage.getItem('zaika-lang') === 'mr'; } catch { return false; } });
  const toggleLang = () => setMr((v) => { try { localStorage.setItem('zaika-lang', v ? 'en' : 'mr'); } catch { /* private mode */ } return !v; });
  const [popularIds, setPopularIds] = useState([]);
  useEffect(() => {
    // A nice extra: if it fails, the menu simply shows without it.
    supabase.rpc('popular_dishes', { p_token: token }).then(({ data }) => Array.isArray(data) && setPopularIds(data), () => {});
  }, [token]);
  const { categories, items: menuItems, loading, error, reload } = useMenu(restaurant.id);

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return categories
      .filter((c) => categoryId === 'all' || c.id === categoryId)
      .map((c) => ({
        ...c,
        items: menuItems.filter(
          (i) => i.category_id === c.id &&
            (!q || i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q))
        ),
      }))
      .filter((s) => s.items.length > 0);
  }, [query, categoryId, categories, menuItems]);

  const popular = popularIds.map((id) => menuItems.find((i) => i.id === id && i.is_available)).filter(Boolean);

  const specials = menuItems.filter((i) => i.is_special && i.is_available);

  const chips = [{ id: 'all', name: 'All' }, ...categories];

  return (
    <div className="-mt-2">
      <button type="button" className="btn btn-ghost-light mb-3 ml-auto flex !py-1.5" onClick={toggleLang}>{mr ? 'English' : 'मराठी'}</button>
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dishes"
          aria-label="Search dishes"
          className="input-light !pl-10 !pr-10"
        />
        {query && (
          <button onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink">
            <X size={18} />
          </button>
        )}
      </div>

      <div className="sticky top-[4.6rem] z-10 -mx-5 mt-3 bg-cream/95 px-5 py-2 backdrop-blur" role="tablist" aria-label="Menu categories">
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {chips.map((c) => (
            <button
              key={c.id}
              role="tab"
              aria-selected={categoryId === c.id}
              onClick={() => setCategoryId(c.id)}
              className={cn(
                'shrink-0 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors',
                categoryId === c.id
                  ? 'border-ember-500 bg-ember-500 text-white'
                  : 'border-cream-line bg-cream-card text-ink-soft hover:bg-cream-deep'
              )}
            >
              {(mr && (c.id === 'all' ? 'सर्व' : CATEGORY_MR[c.name])) || c.name}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="mt-16 flex justify-center"><Loader2 className="animate-spin text-ember-500" aria-label="Loading menu" /></div>
      ) : error ? (
        <div className="mt-16 text-center text-ink-soft">
          <p className="font-semibold text-ink">{error}</p>
          <button className="btn btn-ghost-light mt-4" onClick={reload}>Try again</button>
        </div>
      ) : menuItems.length === 0 ? (
        <div className="mt-16 text-center text-ink-soft">
          <UtensilsCrossed className="mx-auto mb-3 text-ink-faint" size={32} />
          <p className="font-semibold text-ink">The menu is empty right now</p>
          <p className="mt-1 text-sm">Please ask a member of staff.</p>
        </div>
      ) : sections.length === 0 ? (
        <div className="mt-16 text-center text-ink-soft">
          <SearchX className="mx-auto mb-3 text-ink-faint" size={32} />
          <p className="font-semibold text-ink">No dishes match “{query}”</p>
          <p className="mt-1 text-sm">Try a different name, or clear the search.</p>
          <button className="btn btn-ghost-light mt-4" onClick={() => { setQuery(''); setCategoryId('all'); }}>Show full menu</button>
        </div>
      ) : (
        <>
          {specials.length > 0 && categoryId === 'all' && !query.trim() && (
            <section className="mt-4 rounded-2xl bg-gradient-to-br from-ember-600 to-[#E9902B] p-3" aria-labelledby="special-title">
              <h2 id="special-title" className="mb-3 font-display text-2xl font-bold text-white">⭐ {mr ? 'आजचे खास' : 'Today’s special'}</h2>
              <div className="space-y-3">{specials.map((i) => <DishCard key={i.id} item={i} mr={mr} />)}</div>
            </section>
          )}
          {popular.length > 0 && categoryId === 'all' && !query.trim() && (
            <section className="mt-4 rounded-2xl bg-cream-deep p-3" aria-labelledby="popular-title">
              <h2 id="popular-title" className="mb-3 font-display text-2xl font-bold text-ink">{mr ? 'लोकप्रिय पदार्थ' : 'Popular here'}</h2>
              <div className="space-y-3">{popular.map((i) => <DishCard key={i.id} item={i} mr={mr} />)}</div>
            </section>
          )}
          {sections.map((s) => (
            <section key={s.id} className="mt-6" aria-labelledby={`cat-${s.id}`}>
              <h2 id={`cat-${s.id}`} className="mb-3 font-display text-2xl font-bold text-ink">{(mr && CATEGORY_MR[s.name]) || s.name}</h2>
              <div className="space-y-3">{s.items.map((i) => <DishCard key={i.id} item={i} mr={mr} />)}</div>
            </section>
          ))}
        </>
      )}

      <CartBar />
    </div>
  );
}
