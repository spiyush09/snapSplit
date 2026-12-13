import { describe, expect, it } from 'vitest';
import { parseReceipt } from '../lib/parseReceipt';

function scan(...rows: string[]) {
  return parseReceipt(rows.map(text => ({ text, confidence: 92 })), 100);
}

describe('on-device receipt parsing', () => {
  it('reads wrapped names and quantity columns without including header numbers', () => {
    const bill = scan('MOCHA', 'Mumbai 400050', 'Item Qty Rate Amount', 'Cold Coffee', '2 x 180.00 360.00',
      'Club Sandwich 1 220.00 220.00', 'Sub Total 580.00', 'CGST 2.5% 14.50', 'SGST 2.5% 14.50', 'Grand Total Rs.609.00');
    expect(bill.restaurantName).toBe('MOCHA');
    expect(bill.items.map(i => [i.name, i.qty, i.price])).toEqual([['Cold Coffee', 2, 36000], ['Club Sandwich', 1, 22000]]);
    expect(bill.charges.map(c => c.amount)).toEqual([1450, 1450]);
    expect(bill.grandTotal).toBe(60900);
  });

  it('repairs a dropped round-off sign only when it balances the bill', () => {
    const rows = ['Item Amount', 'Meal 520.00', 'Discount 10% 52.00', 'GST 23.40', 'Round Off 0.40'];
    expect(scan(...rows, 'Net Amount Rs .491.00').charges.map(c => c.amount)).toEqual([-5200, 2340, -40]);
    expect(scan(...rows, 'Net Amount 492.00').charges[2]?.amount).toBe(40);
  });

  it('handles multipliers and flags conflicting item math', () => {
    const bill = scan('Item Amount', 'Tea 2 x 30.00', 'Naan 2 60 180', 'Total 240');
    expect(bill.items[0]).toMatchObject({ qty: 2, unitPrice: 3000, price: 6000 });
    expect(bill.items[1]!.confidence).toBeLessThan(0.6);
  });

  it('rejects unreadable photos', () => {
    expect(() => scan('Bill No 33', 'Total 10.00')).toThrow(/No items/);
  });
});
