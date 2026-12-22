import type { Paise, RoundingMode } from './types';

const INR = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const INR_WHOLE = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * ₹ with Indian digit grouping: 12345678 -> "₹1,23,456.78".
 * In rupee rounding mode, whole-rupee amounts drop the ".00".
 */
export function formatINR(paise: Paise, mode: RoundingMode = 'paise'): string {
  const value = paise / 100;
  if (mode === 'rupee' && paise % 100 === 0) return INR_WHOLE.format(value);
  return INR.format(value);
}

/** Parse "1,250.50", "₹ 99", "Rs.40", "-0.40" into paise. Returns null if it isn't an amount. */
export function parseINR(input: string): Paise | null {
  const cleaned = input.replace(/₹|rs\.?|inr|,|\s/gi, '').replace(/[−–]/, '-');
  if (!/^-?(\d+\.?\d{0,2}|\.\d{1,2})$/.test(cleaned)) return null;
  const negative = cleaned.startsWith('-');
  const [whole = '0', frac = ''] = cleaned.replace('-', '').split('.');
  const paise = Number(whole || '0') * 100 + Number(frac.padEnd(2, '0') || '0');
  return negative ? -paise : paise;
}

/** Paise -> editable rupee text: 12050 -> "120.50", 12000 -> "120", 0 -> "". */
export function paiseToInput(paise: Paise): string {
  if (paise === 0) return '';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  return rest === 0 ? `${sign}${rupees}` : `${sign}${rupees}.${String(rest).padStart(2, '0')}`;
}

const GLYPHS: Record<string, string> = { '1/2': '½', '1/3': '⅓', '1/4': '¼', '1/5': '⅕', '1/6': '⅙', '1/8': '⅛' };

/** "1/2" -> "½"; "1/7" -> "1/7"; "1/1" -> "" (had it alone). */
export function fractionGlyph(fraction: string): string {
  if (fraction === '1/1') return '';
  return GLYPHS[fraction] ?? fraction;
}

/** Up to two initials: "Rahul Mehta" -> "RM", "Priya" -> "PR". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? '';
  if (parts.length === 0) return '?';
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  return (first.charAt(0) + (parts[parts.length - 1] ?? '').charAt(0)).toUpperCase();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "7 Dec, 9:42 pm" */
export function formatShortDateTime(ts: number, includeYear = false): string {
  const d = new Date(ts);
  const h = d.getHours();
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const separator = includeYear ? ` ${d.getFullYear()} ·` : ',';
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${separator} ${hour12}:${minutes} ${h < 12 ? 'am' : 'pm'}`;
}

/** "2026-12-07" in local time, for file names. */
export function isoDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** UI label for a person: the one marked "you" reads "Rahul (you)". */
export function personLabel(person: { id: string; name: string }, youId: string | null): string {
  return person.id === youId ? `${person.name} (you)` : person.name;
}
