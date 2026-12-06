import { motion, useReducedMotion, type PanInfo } from 'framer-motion';
import { Minus, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type InputHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { paiseToInput, parseINR } from '../lib/format';
import type { Charge, ChargeType, Item } from '../lib/types';

export const LOW_CONFIDENCE = 0.6;
const SWIPE_DELETE_PX = 96;

/** Inputs shouldn't start a row swipe (that would fight text selection). */
const stopSwipe = (e: PointerEvent) => e.stopPropagation();

/** Edits rupees as text, reports paise. Keeps half-typed text ("12.") while focused. */
export function MoneyInput({
  value,
  onValue,
  allowNegative = false,
  className = '',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number;
  onValue: (paise: number) => void;
  allowNegative?: boolean;
}) {
  const [text, setText] = useState(paiseToInput(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(paiseToInput(value));
  }, [value]);

  return (
    <input
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      value={text}
      onPointerDown={stopSwipe}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onBlur={() => {
        focused.current = false;
        setText(paiseToInput(value));
      }}
      onChange={(e) => {
        const raw = e.target.value;
        const pattern = allowNegative ? /^-?[\d,]*\.?\d{0,2}$/ : /^[\d,]*\.?\d{0,2}$/;
        if (!pattern.test(raw.replace(/₹|\s/g, ''))) return;
        setText(raw);
        const paise = parseINR(raw);
        onValue(paise ?? 0);
      }}
      className={`num inline-field text-right ${className}`}
      {...rest}
    />
  );
}

/** The ⋯ menu with a single Delete action. */
function RowMenu({ label, onDelete }: { label: string; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label={`More options for ${label}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-11 w-11 items-center justify-center rounded-btn text-mute transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <MoreHorizontal size={18} strokeWidth={1.75} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-20 min-w-[140px] rounded-chip border border-line bg-surface-2 p-1">
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            className="flex min-h-[44px] w-full items-center gap-2 rounded-chip px-3 text-sm text-danger hover:bg-surface"
          >
            <Trash2 size={16} strokeWidth={1.75} /> Delete
          </button>
        </div>
      )}
    </div>
  );
}

/** A row you can swipe left to delete, with a red trash reveal behind it. */
function SwipeRow({ index, onDelete, children }: { index: number; onDelete: () => void; children: ReactNode }) {
  const reduce = useReducedMotion();
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x < -SWIPE_DELETE_PX) onDelete();
  };
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -40, transition: { duration: 0.15 } }}
      transition={{ duration: 0.18, delay: reduce ? 0 : Math.min(index, 12) * 0.03 }}
      className="relative overflow-hidden"
    >
      <div aria-hidden className="absolute inset-y-0 right-0 flex w-24 items-center justify-end pr-4 text-danger">
        <Trash2 size={18} strokeWidth={1.75} />
      </div>
      <motion.div
        drag={reduce ? false : 'x'}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={{ left: 0.6, right: 0 }}
        onDragEnd={onDragEnd}
        className="relative bg-surface py-2"
      >
        {children}
      </motion.div>
    </motion.li>
  );
}

export function ItemRow({
  item,
  index,
  onChange,
  onDelete,
  autoFocus,
}: {
  item: Item;
  index: number;
  onChange: (patch: Partial<Item>) => void;
  onDelete: () => void;
  autoFocus?: boolean;
}) {
  const low = item.confidence < LOW_CONFIDENCE;
  const label = item.name || 'this item';

  const setQty = (qty: number) => {
    const next = Math.max(1, Math.min(99, qty));
    const unit = item.unitPrice ?? (item.qty > 0 && item.price % item.qty === 0 ? item.price / item.qty : null);
    onChange(unit !== null ? { qty: next, unitPrice: unit, price: unit * next } : { qty: next });
  };

  return (
    <SwipeRow index={index} onDelete={onDelete}>
      <div className="flex items-center gap-1">
        <label htmlFor={`item-name-${item.id}`} className="sr-only">
          Item name
        </label>
        <input
          id={`item-name-${item.id}`}
          value={item.name}
          placeholder="Item name"
          autoFocus={autoFocus}
          onPointerDown={stopSwipe}
          onChange={(e) => onChange({ name: e.target.value })}
          className="inline-field -ml-2 min-w-0 flex-1 font-medium"
        />
        {low && (
          <span
            role="img"
            tabIndex={0}
            aria-label="Double-check this one"
            title="Double-check this one"
            className="flex h-11 w-6 shrink-0 items-center justify-center"
          >
            <span className="h-2 w-2 rounded-full bg-accent" />
          </span>
        )}
        <RowMenu label={label} onDelete={onDelete} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center rounded-chip bg-surface-2" role="group" aria-label={`Quantity of ${label}`}>
          <button
            type="button"
            aria-label={`Decrease quantity of ${label}`}
            disabled={item.qty <= 1}
            onClick={() => setQty(item.qty - 1)}
            className="flex h-11 w-11 items-center justify-center text-sub hover:text-ink disabled:text-mute"
          >
            <Minus size={14} strokeWidth={2} />
          </button>
          <span className="num w-6 text-center text-sm" aria-live="polite">
            {item.qty}
          </span>
          <button
            type="button"
            aria-label={`Increase quantity of ${label}`}
            disabled={item.qty >= 99}
            onClick={() => setQty(item.qty + 1)}
            className="flex h-11 w-11 items-center justify-center text-sub hover:text-ink disabled:text-mute"
          >
            <Plus size={14} strokeWidth={2} />
          </button>
        </div>
        <MoneyInput
          aria-label={`Price of ${label} in rupees`}
          value={item.price}
          onValue={(price) =>
            onChange({ price, unitPrice: item.qty > 1 && price % item.qty === 0 ? price / item.qty : item.qty === 1 ? price : null, confidence: 1 })
          }
          className="-mr-2 w-32"
        />
      </div>
    </SwipeRow>
  );
}

const CHARGE_TYPES: { value: ChargeType; label: string }[] = [
  { value: 'tax', label: 'Tax' },
  { value: 'service', label: 'Service charge' },
  { value: 'discount', label: 'Discount' },
  { value: 'roundoff', label: 'Round off' },
  { value: 'other', label: 'Other' },
];
export { CHARGE_TYPES };

export function ChargeRow({
  charge,
  index,
  onChange,
  onDelete,
  autoFocus,
}: {
  charge: Charge;
  index: number;
  onChange: (patch: Partial<Charge>) => void;
  onDelete: () => void;
  autoFocus?: boolean;
}) {
  const label = charge.label || 'this charge';
  const isDiscount = charge.type === 'discount';
  return (
    <SwipeRow index={index} onDelete={onDelete}>
      <div className="flex items-center gap-1">
        <label htmlFor={`charge-label-${charge.id}`} className="sr-only">
          Charge name
        </label>
        <input
          id={`charge-label-${charge.id}`}
          value={charge.label}
          placeholder="Charge name"
          autoFocus={autoFocus}
          onPointerDown={stopSwipe}
          onChange={(e) => onChange({ label: e.target.value })}
          className="inline-field -ml-2 min-w-0 flex-1"
        />
        <RowMenu label={label} onDelete={onDelete} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <label className="sr-only" htmlFor={`charge-type-${charge.id}`}>
          Type of {label}
        </label>
        <select
          id={`charge-type-${charge.id}`}
          value={charge.type}
          onPointerDown={stopSwipe}
          onChange={(e) => onChange({ type: e.target.value as ChargeType })}
          className="min-h-[44px] rounded-chip border border-transparent bg-surface-2 px-2 text-sm text-sub focus:border-accent focus:outline-none"
        >
          {CHARGE_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
        <div className="flex items-center">
          {isDiscount && (
            <span className="num text-success" aria-hidden>
              −
            </span>
          )}
          <MoneyInput
            aria-label={`${label} amount in rupees${isDiscount ? ', taken off the bill' : ''}`}
            value={isDiscount ? Math.abs(charge.amount) : charge.amount}
            allowNegative={charge.type === 'roundoff' || charge.type === 'other'}
            onValue={(amount) => onChange({ amount })}
            className={`-mr-2 w-32 ${isDiscount ? 'text-success' : ''}`}
          />
        </div>
      </div>
    </SwipeRow>
  );
}
