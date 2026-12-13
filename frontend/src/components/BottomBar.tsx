import type { ReactNode } from 'react';

/** Fixed on phones, inline with the workspace on desktop. */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="bottom-actions">
      <div>{children}</div>
    </div>
  );
}
