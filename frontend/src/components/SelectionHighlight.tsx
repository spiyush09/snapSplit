import { motion } from 'framer-motion';

/** Share one moving background across the buttons in a single-choice group. */
export function SelectionHighlight({ group }: { group: string }) {
  return (
    <motion.span
      aria-hidden
      className="selection-highlight"
      layoutId={group}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    />
  );
}
