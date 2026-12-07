import { motion } from 'framer-motion';
import { Check } from 'lucide-react';

/** A tap-to-toggle chip. Selected: yellow with black text and a little spring; unselected: surface-2, secondary text. */
export function PersonChip({
  label,
  selected,
  onToggle,
  ariaLabel,
}: {
  label: string;
  selected: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}) {
  return (
    <motion.button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={ariaLabel}
      animate={{ scale: selected ? 1.04 : 1 }}
      whileTap={{ scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 justify-center items-center gap-1.5 rounded-chip px-3 text-sm font-medium transition-colors duration-150 ${
        selected ? 'bg-accent text-on-accent' : 'bg-surface-2 text-sub hover:text-ink'
      }`}
    >
      {selected && <Check size={14} strokeWidth={2.75} aria-hidden />}
      <span className="max-w-[120px] truncate">{label}</span>
    </motion.button>
  );
}
