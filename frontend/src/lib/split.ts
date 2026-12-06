/**
 * The split engine: pure functions, integer paise, no React.
 *
 *  1. Each item's price is split equally among the people assigned to it with
 *     largest-remainder distribution, so the shares sum to the price exactly.
 *     Leftover paise go to whoever has the smallest running subtotal so far
 *     (ties: the person listed first), a stable order that also keeps the odd
 *     paisa from always landing on the same person.
 *  2. A person's subtotal is the sum of their item shares.
 *  3. Every charge except round-off (tax, service, discount, other) is
 *     distributed in proportion to subtotals, again by largest remainder, so
 *     each charge's shares sum exactly to that charge (negative ones too).
 *  4. Round-off isn't spread like a tax: it is absorbed in the final rounding.
 *     paise mode: totals are adjusted by largest remainder so they sum to the
 *       bill total exactly (the round-off shows as a "Round off" line).
 *     rupee mode: totals become whole rupees by largest remainder, summing to
 *       the bill total rounded to the nearest rupee (a "Rounding" line).
 *  5. If every subtotal is 0, charges are split equally.
 */
import type { Assignments, Charge, Item, Paise, Person, PersonShare, RoundingMode, SplitResult } from './types';

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/**
 * Largest-remainder (Hamilton) apportionment of the integer `total` in proportion to `weights`.
 * The result always sums to `total` exactly. Negative totals are apportioned by magnitude.
 * All-zero weights split equally. Ties on the remainder go to the lower `priority`, then the lower index.
 */
export function allocate(total: number, weights: number[], priority?: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (!Number.isInteger(total)) throw new Error(`allocate: total must be an integer paise value, got ${total}`);
  let w = weights.map((x) => BigInt(Math.max(0, Math.round(x))));
  let sumW = w.reduce((a, b) => a + b, 0n);
  if (sumW === 0n) {
    w = w.map(() => 1n);
    sumW = BigInt(n);
  }
  const sign = total < 0 ? -1 : 1;
  const abs = BigInt(Math.abs(total));
  const base: number[] = [];
  const rem: bigint[] = [];
  let given = 0n;
  w.forEach((wi) => {
    const q = (abs * wi) / sumW;
    base.push(Number(q));
    rem.push((abs * wi) % sumW);
    given += q;
  });
  let leftover = Number(abs - given);
  const order = [...Array(n).keys()].sort((a, b) => {
    const ra = rem[a] as bigint;
    const rb = rem[b] as bigint;
    if (ra !== rb) return ra > rb ? -1 : 1;
    const pa = priority?.[a] ?? 0;
    const pb = priority?.[b] ?? 0;
    return pa !== pb ? pa - pb : a - b;
  });
  for (const i of order) {
    if (leftover <= 0) break;
    base[i] = (base[i] as number) + 1;
    leftover--;
  }
  return base.map((v) => (v === 0 ? 0 : v * sign));
}

/** Round paise to the nearest whole rupee, halves away from zero (how Indian POS round-off works). */
export function roundToRupee(paise: Paise): Paise {
  return Math.sign(paise) * Math.round(Math.abs(paise) / 100) * 100;
}

/** Bill total = all items + all charges (round-off included). */
export function billTotalOf(items: Item[], charges: Charge[]): Paise {
  return sum(items.map((i) => i.price)) + sum(charges.map((c) => c.amount));
}

/** Items nobody has been assigned to yet. */
export function unassignedItems(items: Item[], assignments: Assignments, people?: Person[]): Item[] {
  const valid = people ? new Set(people.map((p) => p.id)) : null;
  return items.filter((i) => !(assignments[i.id] ?? []).some((pid) => (valid ? valid.has(pid) : true)));
}

/**
 * Split the bill. Every assigned item, every charge and the round-off are distributed;
 * person totals sum exactly to `billTotal` (paise mode) or to it rounded to the rupee (rupee mode)
 * once every item is assigned.
 */
export function computeSplit(
  items: Item[],
  charges: Charge[],
  people: Person[],
  assignments: Assignments,
  roundingMode: RoundingMode,
): SplitResult {
  const billTotal = billTotalOf(items, charges);
  const n = people.length;
  if (n === 0) return { shares: [], billTotal, roundingMode };

  const index = new Map(people.map((p, i) => [p.id, i]));
  const subtotals: number[] = new Array<number>(n).fill(0);
  const personItems: PersonShare['items'][] = people.map(() => []);

  // 1–2. Item shares -> subtotals
  for (const item of items) {
    const who = [...new Set(assignments[item.id] ?? [])]
      .map((id) => index.get(id))
      .filter((i): i is number => i !== undefined)
      .sort((a, b) => a - b);
    if (who.length === 0) continue;
    const shares = allocate(
      item.price,
      who.map(() => 1),
      who.map((i) => subtotals[i] as number),
    );
    who.forEach((pi, k) => {
      const amount = shares[k] as number;
      subtotals[pi] = (subtotals[pi] as number) + amount;
      (personItems[pi] as PersonShare['items']).push({
        itemId: item.id,
        name: item.name,
        fraction: `1/${who.length}`,
        amount,
      });
    });
  }

  // 3. Proportional charges (everything except round-off)
  const proportional = charges.filter((c) => c.type !== 'roundoff');
  const columns = proportional.map((c) => allocate(c.amount, subtotals));
  const exact = people.map(
    (_, i) => (subtotals[i] as number) + sum(columns.map((col) => col[i] as number)),
  );

  // 4. Round-off absorbed in the final rounding step
  const roundOff = sum(charges.filter((c) => c.type === 'roundoff').map((c) => c.amount));
  let totals: number[];
  let roundingLabel: string;
  if (roundingMode === 'paise') {
    const roShares = allocate(roundOff, subtotals);
    totals = exact.map((e, i) => e + (roShares[i] as number));
    roundingLabel = charges.find((c) => c.type === 'roundoff')?.label ?? 'Round off';
  } else {
    totals = toWholeRupees(exact, roundToRupee(sum(exact) + roundOff));
    roundingLabel = 'Rounding';
  }

  const shares: PersonShare[] = people.map((p, i) => {
    const chargeLines = proportional
      .map((c, j) => ({ chargeId: c.id, label: c.label, amount: (columns[j] as number[])[i] as number }))
      .filter((c) => c.amount !== 0);
    const rounding = (totals[i] as number) - (exact[i] as number);
    if (rounding !== 0) chargeLines.push({ chargeId: 'rounding', label: roundingLabel, amount: rounding });
    return {
      personId: p.id,
      items: personItems[i] as PersonShare['items'],
      itemsSubtotal: subtotals[i] as number,
      charges: chargeLines,
      total: totals[i] as number,
    };
  });
  return { shares, billTotal, roundingMode };
}

/**
 * Round each amount to whole rupees so the rupee totals sum to `target` (a whole-rupee amount):
 * everyone gets their floor, then the remaining rupees go to the largest remainders.
 */
function toWholeRupees(exact: number[], target: Paise): Paise[] {
  const floors = exact.map((e) => Math.floor(e / 100));
  const remainders = exact.map((e, i) => e - (floors[i] as number) * 100);
  let leftover = target / 100 - sum(floors);
  const byRemainderDesc = [...exact.keys()].sort((a, b) => (remainders[b] as number) - (remainders[a] as number) || a - b);
  const result = floors.slice();
  for (let k = 0; leftover > 0; k = (k + 1) % exact.length, leftover--) {
    const i = byRemainderDesc[k] as number;
    result[i] = (result[i] as number) + 1;
  }
  for (let k = exact.length - 1; leftover < 0; k = (k - 1 + exact.length) % exact.length, leftover++) {
    const i = byRemainderDesc[k] as number;
    result[i] = (result[i] as number) - 1;
  }
  return result.map((r) => r * 100);
}

/**
 * Live per-person totals for the Assign screen, while some items are still unassigned.
 * Only assigned items count, and each charge is scaled to the assigned share of the items,
 * so the numbers grow towards the final split as items get assigned.
 */
export function runningTotals(
  items: Item[],
  charges: Charge[],
  people: Person[],
  assignments: Assignments,
  roundingMode: RoundingMode = 'paise',
): Record<string, Paise> {
  const open = new Set(unassignedItems(items, assignments, people).map((i) => i.id));
  const assigned = items.filter((i) => !open.has(i.id));
  const itemsTotal = sum(items.map((i) => i.price));
  const assignedTotal = sum(assigned.map((i) => i.price));
  const scaled =
    open.size === 0
      ? charges
      : charges.map((c) => ({
          ...c,
          amount: itemsTotal === 0 ? 0 : Math.round((c.amount * assignedTotal) / itemsTotal),
        }));
  const result = computeSplit(assigned, scaled, people, assignments, roundingMode);
  return Object.fromEntries(result.shares.map((s) => [s.personId, assigned.length === 0 ? 0 : s.total]));
}
