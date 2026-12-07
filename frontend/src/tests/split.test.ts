import { describe, expect, it } from 'vitest';
import { allocate, billTotalOf, computeSplit, roundToRupee, runningTotals, unassignedItems } from '../lib/split';
import type { Assignments, Charge, ChargeType, Item, Person, RoundingMode, SplitResult } from '../lib/types';

const item = (id: string, price: number, name = id): Item => ({
  id,
  name,
  qty: 1,
  unitPrice: price,
  price,
  confidence: 1,
});
const charge = (id: string, type: ChargeType, amount: number, label = id): Charge => ({ id, label, type, amount });
const person = (id: string, name = id): Person => ({ id, name, color: '#888' });

const totalOf = (r: SplitResult, id: string): number => r.shares.find((s) => s.personId === id)?.total ?? NaN;
const sumTotals = (r: SplitResult): number => r.shares.reduce((a, s) => a + s.total, 0);
const chargeShare = (r: SplitResult, pid: string, cid: string): number =>
  r.shares.find((s) => s.personId === pid)?.charges.find((c) => c.chargeId === cid)?.amount ?? 0;

const A = person('a', 'Aman');
const B = person('b', 'Priya');
const C = person('c', 'Rahul');

describe('allocate', () => {
  it('always sums to the total, including negatives', () => {
    expect(allocate(10000, [1, 1, 1])).toEqual([3334, 3333, 3333]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(allocate(7, [0, 0])).toEqual([4, 3]);
    expect(allocate(0, [5, 5])).toEqual([0, 0]);
  });
});

describe('computeSplit', () => {
  it('splits one item equally between 2 people', () => {
    const r = computeSplit([item('i1', 20000)], [], [A, B], { i1: ['a', 'b'] }, 'paise');
    expect(totalOf(r, 'a')).toBe(10000);
    expect(totalOf(r, 'b')).toBe(10000);
    expect(r.shares[0]?.items[0]?.fraction).toBe('1/2');
  });

  it('splits a ₹100 item between 3 people into 3334/3333/3333', () => {
    const r = computeSplit([item('i1', 10000)], [], [A, B, C], { i1: ['a', 'b', 'c'] }, 'paise');
    const amounts = r.shares.map((s) => s.total).sort((x, y) => y - x);
    expect(amounts).toEqual([3334, 3333, 3333]);
    expect(sumTotals(r)).toBe(10000);
  });

  it('distributes tax in proportion to subtotal', () => {
    const items = [item('i1', 30000), item('i2', 10000)];
    const r = computeSplit(items, [charge('gst', 'tax', 2000)], [A, B], { i1: ['a'], i2: ['b'] }, 'paise');
    expect(chargeShare(r, 'a', 'gst')).toBe(1500);
    expect(chargeShare(r, 'b', 'gst')).toBe(500);
    expect(chargeShare(r, 'a', 'gst')).toBe(3 * chargeShare(r, 'b', 'gst'));
    expect(sumTotals(r)).toBe(r.billTotal);
  });

  it('distributes a negative discount in proportion to subtotal', () => {
    const items = [item('i1', 30000), item('i2', 10000)];
    const r = computeSplit(items, [charge('d', 'discount', -4000)], [A, B], { i1: ['a'], i2: ['b'] }, 'paise');
    expect(chargeShare(r, 'a', 'd')).toBe(-3000);
    expect(chargeShare(r, 'b', 'd')).toBe(-1000);
    expect(totalOf(r, 'a')).toBe(27000);
    expect(totalOf(r, 'b')).toBe(9000);
    expect(r.billTotal).toBe(36000);
  });

  it('handles service charge + CGST + SGST together', () => {
    const items = [item('i1', 45000), item('i2', 30000), item('i3', 25000)];
    const charges = [
      charge('svc', 'service', 10000),
      charge('cgst', 'tax', 2750),
      charge('sgst', 'tax', 2750),
    ];
    const r = computeSplit(items, charges, [A, B, C], { i1: ['a'], i2: ['b'], i3: ['a', 'b', 'c'] }, 'paise');
    for (const c of charges) {
      expect(r.shares.reduce((acc, s) => acc + chargeShare(r, s.personId, c.id), 0)).toBe(c.amount);
    }
    expect(r.billTotal).toBe(115500);
    expect(sumTotals(r)).toBe(115500);
  });

  it('absorbs a positive round-off', () => {
    const items = [item('i1', 33333), item('i2', 33333)];
    const r = computeSplit(items, [charge('ro', 'roundoff', 34)], [A, B], { i1: ['a'], i2: ['b'] }, 'paise');
    expect(r.billTotal).toBe(66700);
    expect(sumTotals(r)).toBe(66700);
  });

  it('absorbs a negative round-off', () => {
    const items = [item('i1', 33340), item('i2', 33300)];
    const r = computeSplit(items, [charge('ro', 'roundoff', -40)], [A, B], { i1: ['a'], i2: ['b'] }, 'paise');
    expect(r.billTotal).toBe(66600);
    expect(sumTotals(r)).toBe(66600);
    r.shares.forEach((s) => expect(Number.isInteger(s.total)).toBe(true));
  });

  it('rounds to whole rupees in rupee mode, summing to the rounded bill total', () => {
    const items = [item('i1', 10000)];
    const r = computeSplit(items, [charge('gst', 'tax', 500)], [A, B, C], { i1: ['a', 'b', 'c'] }, 'rupee');
    expect(r.billTotal).toBe(10500);
    r.shares.forEach((s) => expect(s.total % 100).toBe(0));
    expect(sumTotals(r)).toBe(roundToRupee(10500));
    expect(r.shares.map((s) => s.total).sort((x, y) => y - x)).toEqual([3500, 3500, 3500]);
  });

  it('rupee mode with an uneven bill adds a Rounding line', () => {
    const items = [item('i1', 10001)];
    const r = computeSplit(items, [], [A, B, C], { i1: ['a', 'b', 'c'] }, 'rupee');
    expect(sumTotals(r)).toBe(10000);
    r.shares.forEach((s) => expect(s.total % 100).toBe(0));
    expect(r.shares.some((s) => s.charges.some((c) => c.chargeId === 'rounding'))).toBe(true);
  });

  it('a single person pays everything', () => {
    const items = [item('i1', 12345), item('i2', 6789)];
    const charges = [charge('svc', 'service', 1000), charge('ro', 'roundoff', -34)];
    const r = computeSplit(items, charges, [A], { i1: ['a'], i2: ['a'] }, 'paise');
    expect(totalOf(r, 'a')).toBe(r.billTotal);
    expect(r.billTotal).toBe(20100);
  });

  it('a person with nothing assigned owes 0 and is still listed', () => {
    const r = computeSplit([item('i1', 5000)], [charge('t', 'tax', 250)], [A, B, C], { i1: ['a', 'b'] }, 'paise');
    expect(r.shares).toHaveLength(3);
    expect(totalOf(r, 'c')).toBe(0);
    expect(r.shares[2]?.items).toEqual([]);
    expect(sumTotals(r)).toBe(5250);
  });

  it('splits charges equally when every subtotal is 0', () => {
    const r = computeSplit([item('i1', 0)], [charge('svc', 'service', 900)], [A, B, C], { i1: ['a', 'b', 'c'] }, 'paise');
    expect(r.shares.map((s) => s.total)).toEqual([300, 300, 300]);
  });

  it('handles an item priced 0', () => {
    const items = [item('i1', 0), item('i2', 5000)];
    const r = computeSplit(items, [], [A, B], { i1: ['a'], i2: ['b'] }, 'paise');
    expect(totalOf(r, 'a')).toBe(0);
    expect(totalOf(r, 'b')).toBe(5000);
  });

  it('returns no shares when there are no people', () => {
    const r = computeSplit([item('i1', 5000)], [], [], {}, 'paise');
    expect(r.shares).toEqual([]);
    expect(r.billTotal).toBe(5000);
  });
});

describe('unassignedItems', () => {
  const items = [item('i1', 100), item('i2', 200), item('i3', 300)];
  it('lists items with nobody on them', () => {
    expect(unassignedItems(items, { i1: ['a'], i2: [] }).map((i) => i.id)).toEqual(['i2', 'i3']);
  });
  it('ignores people that no longer exist', () => {
    expect(unassignedItems(items, { i1: ['ghost'], i2: ['a'], i3: ['a'] }, [A]).map((i) => i.id)).toEqual(['i1']);
  });
});

describe('runningTotals', () => {
  const items = [item('i1', 30000), item('i2', 10000)];
  const charges = [charge('gst', 'tax', 2000)];

  it('is 0 for everyone before anything is assigned', () => {
    expect(runningTotals(items, charges, [A, B], {})).toEqual({ a: 0, b: 0 });
  });

  it('counts assigned items and scales charges while items are open', () => {
    // i1 is 3/4 of the items, so 3/4 of the tax is counted.
    expect(runningTotals(items, charges, [A, B], { i1: ['a'] })).toEqual({ a: 31500, b: 0 });
  });

  it('matches computeSplit once everything is assigned', () => {
    const asg = { i1: ['a'], i2: ['a', 'b'] };
    const r = computeSplit(items, charges, [A, B], asg, 'paise');
    expect(runningTotals(items, charges, [A, B], asg)).toEqual({ a: totalOf(r, 'a'), b: totalOf(r, 'b') });
  });
});

/** mulberry32: a small seeded PRNG, so a failing case can be reproduced from its seed. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBill(rand: () => number) {
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const items = Array.from({ length: int(1, 15) }, (_, i) => item(`i${i}`, int(0, 250000)));
  const people = Array.from({ length: int(2, 8) }, (_, i) => person(`p${i}`));
  const assignments: Assignments = {};
  for (const it of items) {
    const chosen = people.filter(() => rand() < 0.4).map((p) => p.id);
    assignments[it.id] = chosen.length ? chosen : [(people[int(0, people.length - 1)] as Person).id];
  }
  const itemsTotal = items.reduce((a, i) => a + i.price, 0);
  const charges: Charge[] = [];
  if (rand() < 0.7) {
    const gst = Math.round(itemsTotal * 0.025);
    charges.push(charge('cgst', 'tax', gst), charge('sgst', 'tax', gst));
  }
  if (rand() < 0.5) charges.push(charge('svc', 'service', Math.round(itemsTotal * (int(5, 10) / 100))));
  if (rand() < 0.4) charges.push(charge('disc', 'discount', -int(0, Math.floor(itemsTotal / 5))));
  if (rand() < 0.2) charges.push(charge('oth', 'other', int(-5000, 5000)));
  if (rand() < 0.6) charges.push(charge('ro', 'roundoff', int(-99, 99)));
  return { items, people, assignments, charges };
}

describe('property: 500 random bills', () => {
  const modes: RoundingMode[] = ['paise', 'rupee'];
  for (const mode of modes) {
    it(`person totals always add up (${mode} mode)`, () => {
      for (let seed = 1; seed <= 500; seed++) {
        const { items, people, assignments, charges } = randomBill(mulberry32(seed));
        const r = computeSplit(items, charges, people, assignments, mode);
        const ctx = `seed ${seed}, ${mode}`;
        expect(r.billTotal, ctx).toBe(billTotalOf(items, charges));
        r.shares.forEach((s) => expect(Number.isInteger(s.total), ctx).toBe(true));
        if (mode === 'paise') {
          expect(sumTotals(r), ctx).toBe(r.billTotal);
        } else {
          expect(sumTotals(r), ctx).toBe(roundToRupee(r.billTotal));
          r.shares.forEach((s) => expect(s.total % 100, ctx).toBe(0));
        }
        for (const c of charges.filter((ch) => ch.type !== 'roundoff')) {
          const got = people.reduce((a, p) => a + chargeShare(r, p.id, c.id), 0);
          expect(got, `${ctx}, charge ${c.id}`).toBe(c.amount);
        }
        for (const s of r.shares) {
          expect(s.items.reduce((a, i) => a + i.amount, 0), ctx).toBe(s.itemsSubtotal);
        }
      }
    });
  }
});
