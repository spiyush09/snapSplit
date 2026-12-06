/** Money is always integer paise (₹1 = 100 paise). */
export type Paise = number;

export type ChargeType = 'tax' | 'service' | 'discount' | 'roundoff' | 'other';

export type RoundingMode = 'paise' | 'rupee';

export interface Item {
  id: string;
  name: string;
  qty: number;
  unitPrice: Paise | null;
  price: Paise;
  /** OCR confidence 0–1; items typed in by hand are 1. */
  confidence: number;
}

export interface Charge {
  id: string;
  label: string;
  type: ChargeType;
  /** Discounts and negative round-offs are negative. */
  amount: Paise;
}

export interface Person {
  id: string;
  name: string;
  /** One of the 8 muted avatar colours. */
  color: string;
}

/** itemId -> personIds */
export type Assignments = Record<string, string[]>;

export interface PersonShare {
  personId: string;
  /** fraction like "1/2"; "1/1" when the person had the item alone */
  items: { itemId: string; name: string; fraction: string; amount: Paise }[];
  itemsSubtotal: Paise;
  charges: { chargeId: string; label: string; amount: Paise }[];
  total: Paise;
}

export interface SplitResult {
  shares: PersonShare[];
  billTotal: Paise;
  roundingMode: RoundingMode;
}

/** What POST /api/scan returns, in camelCase. */
export interface ScannedBill {
  restaurantName: string | null;
  items: Item[];
  charges: Charge[];
  subtotal: Paise | null;
  grandTotal: Paise | null;
  warnings: string[];
  processingMs: number;
}

/** A finished split saved to localStorage history. */
export interface HistoryEntry {
  id: string;
  createdAt: number;
  restaurantName: string | null;
  items: Item[];
  charges: Charge[];
  people: Person[];
  assignments: Assignments;
  roundingMode: RoundingMode;
  youId: string | null;
  payerId: string | null;
  payerUpi: string;
  result: SplitResult;
}
