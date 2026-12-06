import type { ReactNode } from 'react';

/** Sticky bottom action bar, aligned to the 480px content column. */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto w-full max-w-app px-5 py-3">{children}</div>
    </div>
  );
}
