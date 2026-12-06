import { initials } from '../lib/format';

/** Round avatar with initials on one of the 8 muted colours. */
export function Avatar({ name, color, size = 36, className = '' }: { name: string; color: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), backgroundColor: color }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-ink ring-1 ring-inset ring-white/5 ${className}`}
    >
      {initials(name)}
    </span>
  );
}
