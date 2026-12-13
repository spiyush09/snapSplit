import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';

interface ReceiptCardProps extends HTMLAttributes<HTMLDivElement> {
  /** Zig-zag torn bottom edge, like a slip off a thermal printer roll. */
  perforated?: boolean;
  children: ReactNode;
}

/** A card that reads as a receipt: surface background, dashed dividers inside, optional zig-zag edge. */
export const ReceiptCard = forwardRef<HTMLDivElement, ReceiptCardProps>(function ReceiptCard(
  { perforated = true, className = '', children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={`bg-surface ${perforated ? 'perforated' : 'border border-line'} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
});

/** 1px dashed divider. */
export function Dashed({ className = '' }: { className?: string }) {
  return <hr className={`dash ${className}`} />;
}

/** A receipt row: label left, amount right. */
export function Line({ label, value, className = '' }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className={`receipt-line ${className}`}>
      <span className="min-w-0 text-sub">{label}</span>
      <span className="receipt-leader" aria-hidden />
      <span>{value}</span>
    </div>
  );
}
