import type { ReactNode } from 'react';

/** Notice with a 1px left border: accent for warnings, danger for errors. */
export function Banner({ tone = 'warning', children, className = '' }: { tone?: 'warning' | 'error'; children: ReactNode; className?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`border-l bg-surface px-4 py-3 text-[15px] leading-snug text-ink ${
        tone === 'error' ? 'border-danger' : 'border-accent'
      } ${className}`}
    >
      {children}
    </div>
  );
}
