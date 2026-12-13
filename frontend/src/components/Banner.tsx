import type { ReactNode } from 'react';

/** Notice with a tinted background and a matching left border. */
export function Banner({ tone = 'warning', children, className = '' }: { tone?: 'warning' | 'error'; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-chip border-l-4 px-4 py-3 text-[15px] leading-snug text-ink ${
        tone === 'error' ? 'border-danger bg-red-50' : 'border-accent bg-amber-50'
      } ${className}`}
    >
      {children}
    </div>
  );
}
