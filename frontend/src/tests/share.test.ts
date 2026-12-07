import { describe, expect, it } from 'vitest';
import { isValidUpiId, summaryText, upiLink, whatsappUrl } from '../lib/share';
import type { Person, SplitResult } from '../lib/types';

const people: Person[] = [
  { id: 'r', name: 'Rahul', color: '#888' },
  { id: 'p', name: 'Priya', color: '#888' },
  { id: 'a', name: 'Aman', color: '#888' },
  { id: 'm', name: 'Meera', color: '#888' },
];
const share = (personId: string, total: number) => ({ personId, items: [], itemsSubtotal: total, charges: [], total });
const result: SplitResult = {
  shares: [share('r', 29000), share('p', 31000), share('a', 31000), share('m', 9500)],
  billTotal: 100500,
  roundingMode: 'paise',
};

describe('summaryText', () => {
  it('matches the WhatsApp share format exactly', () => {
    const text = summaryText({
      restaurantName: 'Cafe Mocha',
      people,
      result,
      youId: 'm',
      payerId: 'r',
      payerUpi: 'rahul@okaxis',
    });
    expect(text.replace(/ | /g, ' ')).toBe(
      [
        '🧾 Cafe Mocha — split with SnapSplit',
        '',
        'Rahul: ₹290.00',
        'Priya: ₹310.00',
        'Aman: ₹310.00',
        'You: ₹95.00',
        '',
        'Total: ₹1,005.00',
        'Pay Rahul at: rahul@okaxis',
      ].join('\n'),
    );
  });

  it('leaves out the pay line when the UPI ID is invalid', () => {
    const text = summaryText({ restaurantName: 'X', people, result, youId: null, payerId: 'r', payerUpi: 'rahul' });
    expect(text).not.toContain('Pay ');
    expect(text.split('\n').at(-1)).toMatch(/^Total: /);
  });

  it('falls back to "Our bill" with no restaurant name', () => {
    const text = summaryText({ restaurantName: null, people, result, youId: null, payerId: null, payerUpi: '' });
    expect(text.startsWith('🧾 Our bill — split with SnapSplit\n\n')).toBe(true);
  });
});

describe('UPI', () => {
  it('validates IDs', () => {
    expect(isValidUpiId('rahul@okaxis')).toBe(true);
    expect(isValidUpiId('rahul.m-1@ybl')).toBe(true);
    expect(isValidUpiId('rahul')).toBe(false);
    expect(isValidUpiId('@okaxis')).toBe(false);
    expect(isValidUpiId('rahul@1bank')).toBe(false);
  });

  it('builds an encoded upi://pay link', () => {
    const link = upiLink({ upiId: 'rahul@okaxis', payeeName: 'Rahul M', amount: 31000, restaurantName: 'Cafe Mocha' });
    expect(link).toBe('upi://pay?pa=rahul%40okaxis&pn=Rahul%20M&am=310.00&cu=INR&tn=SnapSplit%20-%20Cafe%20Mocha');
    expect(link).not.toContain('+');
    const amt = upiLink({ upiId: 'a@b1', payeeName: 'A', amount: 5, restaurantName: null });
    expect(amt).toContain('am=0.05');
  });
});

describe('whatsappUrl', () => {
  it('URL-encodes the text', () => {
    expect(whatsappUrl('Hi & bye\n₹1')).toBe('https://wa.me/?text=Hi%20%26%20bye%0A%E2%82%B91');
  });
});
