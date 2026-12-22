import { cn } from '../../lib/cn.js';

/** Shows the dish photo when one exists, otherwise a warm placeholder tile. */
export default function DishImage({ item, className }) {
  if (item.image_url) {
    return <img src={item.image_url} alt={item.name} loading="lazy" className={cn('object-cover', className)} />;
  }
  return (
    <div
      aria-hidden="true"
      className={cn('grid place-items-center bg-gradient-to-br from-ember-100 via-cream-deep to-ember-200', className)}
    >
      <span className="font-display text-3xl font-bold text-ember-600/70">{item.name[0]}</span>
    </div>
  );
}
