import { formatINR } from './format';
import type { Paise, Person, SplitResult } from './types';

export const UPI_ID_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/;

export function isValidUpiId(value: string): boolean {
  return UPI_ID_RE.test(value.trim());
}

/** upi://pay link with every parameter URL-encoded. Amount in rupees with 2 decimals. */
export function upiLink(opts: { upiId: string; payeeName: string; amount: Paise; restaurantName: string | null }): string {
  const params = [
    ['pa', opts.upiId.trim()],
    ['pn', opts.payeeName],
    ['am', (opts.amount / 100).toFixed(2)],
    ['cu', 'INR'],
    ['tn', `SnapSplit - ${opts.restaurantName?.trim() || 'Bill'}`],
  ];
  return `upi://pay?${params.map(([k, v]) => `${k}=${encodeURIComponent(v as string)}`).join('&')}`;
}

/** How a person is named in shared text: the one marked "you" is "You". */
export function displayName(person: Person, youId: string | null): string {
  return person.id === youId ? 'You' : person.name;
}

/**
 * The WhatsApp / clipboard summary, in the spec's format:
 *
 *   🧾 Cafe Mocha — split with SnapSplit
 *
 *   Rahul: ₹290.00
 *   You: ₹95.00
 *
 *   Total: ₹1,005.00
 *   Pay Rahul at: rahul@okaxis
 */
export function summaryText(opts: {
  restaurantName: string | null;
  people: Person[];
  result: SplitResult;
  youId: string | null;
  payerId: string | null;
  payerUpi: string;
}): string {
  const { result, people, youId } = opts;
  const mode = result.roundingMode;
  const byId = new Map(people.map((p) => [p.id, p]));
  const lines = [`🧾 ${opts.restaurantName?.trim() || 'Our bill'} — split with SnapSplit`, ''];
  for (const share of result.shares) {
    const person = byId.get(share.personId);
    if (person) lines.push(`${displayName(person, youId)}: ${formatINR(share.total, mode)}`);
  }
  const total = result.shares.reduce((a, s) => a + s.total, 0);
  lines.push('', `Total: ${formatINR(total, mode)}`);
  const payer = opts.payerId ? byId.get(opts.payerId) : undefined;
  if (payer && isValidUpiId(opts.payerUpi)) lines.push(`Pay ${payer.name} at: ${opts.payerUpi.trim()}`);
  return lines.join('\n');
}

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Copy text to the clipboard, falling back to a hidden textarea where the async API isn't available. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
