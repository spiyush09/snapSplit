import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { create } from 'zustand';

interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastState {
  message: string | null;
  action: ToastAction | null;
  key: number;
  show: (message: string, action?: ToastAction) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  action: null,
  key: 0,
  show: (message, action) => set((s) => ({ message, action: action ?? null, key: s.key + 1 })),
  hide: () => set({ message: null, action: null }),
}));

/** Bottom-centre toast: 3s, or 5s when it carries an undo action. */
export function Toast() {
  const { message, action, key, hide } = useToast();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(hide, action ? 5000 : 3000);
    return () => clearTimeout(t);
  }, [message, action, key, hide]);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-5">
      <AnimatePresence>
        {message && (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            role="status"
            className="pointer-events-auto flex items-center gap-4 rounded-btn border border-line bg-surface-2 py-2 pl-4 pr-2 text-sm font-medium text-ink"
          >
            <span className="py-2">{message}</span>
            {action && (
              <button
                type="button"
                onClick={() => {
                  action.onClick();
                  hide();
                }}
                className="min-h-[44px] rounded-chip px-3 font-semibold text-ink underline hover:bg-surface"
              >
                {action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
