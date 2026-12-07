import { describe, expect, it } from 'vitest';
import { formatINR, fractionGlyph, initials, paiseToInput, parseINR } from '../lib/format';

// Intl may put a narrow no-break space or similar between parts on some ICU builds; normalise.
const norm = (s: string) => s.replace(/\s/g, '');

describe('formatINR', () => {
  it('uses Indian digit grouping', () => {
    expect(norm(formatINR(12345678))).toBe('₹1,23,456.78');
    expect(norm(formatINR(12500050))).toBe('₹1,25,000.50');
    expect(norm(formatINR(1234567800))).toBe('₹1,23,45,678.00');
    expect(norm(formatINR(99))).toBe('₹0.99');
  });

  it('formats zero and negatives', () => {
    expect(norm(formatINR(0))).toBe('₹0.00');
    expect(norm(formatINR(-4000))).toBe('-₹40.00');
  });

  it('hides .00 only in rupee mode', () => {
    expect(norm(formatINR(100000))).toBe('₹1,000.00');
    expect(norm(formatINR(100000, 'rupee'))).toBe('₹1,000');
    expect(norm(formatINR(100050, 'rupee'))).toBe('₹1,000.50');
  });
});

describe('parseINR', () => {
  it('parses common amount strings into paise', () => {
    expect(parseINR('1,250.50')).toBe(125050);
    expect(parseINR('₹99')).toBe(9900);
    expect(parseINR('₹ 99')).toBe(9900);
    expect(parseINR('Rs.40')).toBe(4000);
    expect(parseINR('-0.40')).toBe(-40);
    expect(parseINR('.5')).toBe(50);
    expect(parseINR('12.')).toBe(1200);
  });

  it('returns null for junk', () => {
    expect(parseINR('abc')).toBeNull();
    expect(parseINR('')).toBeNull();
    expect(parseINR('1.234')).toBeNull();
    expect(parseINR('1-2')).toBeNull();
  });

  it('round-trips with paiseToInput', () => {
    for (const p of [1, 99, 100, 12050, 125050, -40]) {
      expect(parseINR(paiseToInput(p))).toBe(p);
    }
  });
});

describe('helpers', () => {
  it('paiseToInput', () => {
    expect(paiseToInput(12050)).toBe('120.50');
    expect(paiseToInput(12000)).toBe('120');
    expect(paiseToInput(0)).toBe('');
  });
  it('fractionGlyph', () => {
    expect(fractionGlyph('1/2')).toBe('½');
    expect(fractionGlyph('1/7')).toBe('1/7');
    expect(fractionGlyph('1/1')).toBe('');
  });
  it('initials', () => {
    expect(initials('Rahul Mehta')).toBe('RM');
    expect(initials('Priya')).toBe('PR');
    expect(initials('  ')).toBe('?');
  });
});
