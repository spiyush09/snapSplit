import { ScanError } from './api';
import type { ChargeType, ScannedBill } from './types';

interface TextLine { text: string; confidence: number }

const header = /\b(item|description|particulars|qty|product|dish)\b.*\b(qty|amount|rate|price|amt|total)\b/i;
const metadata = /\b(gstin|fssai|invoice|table|cashier|steward|waiter|date|time|phone|mobile|token|order|ph|tel|address|paid|cash|change|balance|payment|thank|visit|bill no)\b/i;
const charges: [RegExp, ChargeType][] = [
  [/\b(cgst|sgst|igst|gst|vat|tax|cess)\b/i, 'tax'],
  [/\b(disc|discount|less)\b/i, 'discount'],
  [/\b(service|svc|s\/c)\b/i, 'service'],
  [/\bround(?:ing|ed)?\s*off\b/i, 'roundoff'],
  [/\b(packaging|packing|delivery|container|convenience)\b/i, 'other'],
];

function money(text: string) {
  const value = text.replace(/,(\d{2})$/, '.$1').replaceAll(',', '');
  return Math.round(Number(value) * 100);
}

/** Parse English receipt rows from the embedded OCR worker. Prices are stored in paise. */
export function parseReceipt(lines: TextLine[], processingMs: number): ScannedBill {
  const bill: ScannedBill = {
    restaurantName: null, items: [], charges: [], grandTotal: null, subtotal: null, warnings: [], processingMs,
  };
  const start = lines.findIndex(line => header.test(line.text));
  let pending = '';
  let summary = false;
  for (const [index, line] of lines.entries()) {
    const text = line.text.trim().replace(/(?:₹|\bRs\s*\.?|\bINR)\s*(?=\d)/gi, '')
      .replace(/(\d)\s*[.]\s*(\d{2})\b/g, '$1.$2').replace(/[−–]/g, '-');
    if (metadata.test(text) || !/[a-z0-9]/i.test(text)) continue;
    if ((index < start || (start < 0 && index === 0)) && !bill.restaurantName && /[a-z]{3}/i.test(text) && !/\d/.test(text)) {
      bill.restaurantName = text;
    }
    if (index <= start || header.test(text)) continue;
    const match = text.match(/^(?:(.*?)\s+)?(-?\d[\d,]*(?:\.\d{1,2})?)$/);
    if (!match) {
      if (!summary && (start >= 0 || bill.items.length) && /[a-z]{2}/i.test(text)) pending = text;
      continue;
    }
    let label = (match[1] ?? '').trim().replace(/[:=]+$/, '').trim();
    let amount = money(match[2]!);
    if (!Number.isSafeInteger(amount) || Math.abs(amount) > 99999999) continue;
    if (/^(sub\s*total|item total|gross amount|food total)\b/i.test(label)) {
      bill.subtotal = amount;
      summary = true;
      continue;
    }
    if (/^(grand\s*total|net\s*(amount|total|payable|bill)|total|amount (due|payable)|bill amount|payable)\b/i.test(label)) {
      bill.grandTotal = amount;
      summary = true;
      continue;
    }
    const charge = charges.find(([pattern]) => pattern.test(label));
    if (charge) {
      summary = true;
      const type = charge[1];
      if (amount) bill.charges.push({ id: 'charge_' + (bill.charges.length + 1), type, label,
        amount: type === 'discount' ? -Math.abs(amount) : amount });
      continue;
    }
    if (summary || amount <= 0 || /\b(road|street|floor|sector|lane|nagar|pin)\b/i.test(label)) continue;
    // A receipt may put the name above "2 x 180.00 360.00" or in the same row.
    label = (pending + ' ' + label).trim();
    pending = '';
    const columns = label.match(/^(.*?)\s+(\d{1,3})(?:\.00)?\s*(?:[x×*@]\s*|\s+)([\d,]+(?:\.\d{1,2})?)$/i);
    const multiplier = label.match(/^(.+?)\s+(\d{1,2})\s*[x×@*]$/i);
    const leading = label.match(/^(\d{1,2})\s*[x×]\s*(.+)$/i);
    const trailing = label.match(/^(.+?)\s+(\d{1,2})$/);
    let qty = 1;
    let unitPrice: number | null = amount;
    if (columns) {
      label = columns[1]!.replace(/^\d+[.)]?\s+/, '');
      qty = Number(columns[2]);
      unitPrice = money(columns[3]!);
    } else if (multiplier) {
      label = multiplier[1]!;
      qty = Number(multiplier[2]);
      amount *= qty;
    } else if (leading || (trailing && amount % Number(trailing[2]) === 0 && Number(trailing[2]) <= 20)) {
      qty = Number(leading?.[1] ?? trailing![2]);
      label = leading?.[2] ?? trailing![1]!;
      unitPrice = amount % qty === 0 ? amount / qty : null;
    }
    if (!/[a-z]{2}/i.test(label) || qty < 1 || !Number.isSafeInteger(unitPrice ?? 0)) continue;
    const verified = unitPrice !== null && unitPrice * qty === amount;
    bill.items.push({ id: 'item_' + (bill.items.length + 1), name: label, qty, unitPrice, price: amount,
      confidence: Math.min(verified ? 1 : 0.4, line.confidence / 100) });
  }
  if (!bill.items.length) throw new ScanError('No items found. Try a sharper photo with the full receipt in view.', 422);
  const subtotal = bill.items.reduce((sum, item) => sum + item.price, 0);
  // A faint minus before round-off often disappears. Only flip it on an exact match.
  const total = bill.charges.reduce((sum, charge) => sum + charge.amount, subtotal);
  const rounding = bill.charges.find(charge => charge.type === 'roundoff');
  if (rounding && total - 2 * rounding.amount === bill.grandTotal) rounding.amount *= -1;
  if (bill.subtotal !== null && bill.subtotal !== subtotal) bill.warnings.push('Check the items against the printed subtotal.');
  if (bill.grandTotal === null) bill.warnings.push('Check the prices and charges. The printed total was unclear.');
  return bill;
}
