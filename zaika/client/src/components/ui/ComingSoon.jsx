import { Hammer } from 'lucide-react';
import { cn } from '../../lib/cn.js';

/** Honest placeholder: says which phase delivers the feature. No fake data. */
export default function ComingSoon({ title, phase, children, tone = 'dark' }) {
  const dark = tone === 'dark';
  return (
    <div className={cn('mx-auto max-w-xl p-6 text-center', dark ? 'text-coal-300' : 'text-ink-soft')}>
      <div className={cn(
        'mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl',
        dark ? 'bg-coal-600 text-ember-300' : 'bg-ember-100 text-ember-600'
      )}>
        <Hammer size={22} />
      </div>
      <h1 className={cn('font-display text-2xl font-bold', dark ? 'text-cream' : 'text-ink')}>{title}</h1>
      <p className="mt-2 text-sm">{children}</p>
      <p className={cn('mt-4 inline-block rounded-full px-3 py-1 text-xs font-semibold',
        dark ? 'bg-coal-600 text-ember-300' : 'bg-ember-100 text-ember-700')}>
        Built in Phase {phase}
      </p>
    </div>
  );
}
