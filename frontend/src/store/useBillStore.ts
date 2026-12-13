import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { Assignments, Charge, ChargeType, Item, Person, RoundingMode, ScannedBill } from '../lib/types';

/** Muted avatar colours on dark: never neon, never gradients. */
export const AVATAR_COLORS = ['#3B3B2E', '#2E3B33', '#2E343B', '#3B2E2E', '#352E3B', '#3B352E', '#2E3B3B', '#333333'];

const CHARGE_LABELS: Record<ChargeType, string> = {
  tax: 'GST',
  service: 'Service charge',
  discount: 'Discount',
  roundoff: 'Round off',
  other: 'Other',
};

let seq = 0;
function newId(prefix: string): string {
  seq += 1;
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface BillState {
  /** The photo being scanned (a downscaled data URL, so it survives a refresh). */
  imageDataUrl: string | null;
  /** True once there is a bill to work on (scanned, or empty for manual entry). */
  hasBill: boolean;
  restaurantName: string;
  items: Item[];
  charges: Charge[];
  printedGrandTotal: number | null;
  warnings: string[];
  people: Person[];
  assignments: Assignments;
  roundingMode: RoundingMode;
  youId: string | null;
  payerId: string | null;
  createdAt: number;

  startScan: (imageDataUrl: string) => void;
  applyScan: (bill: ScannedBill) => void;
  startManual: (imageDataUrl?: string) => void;
  setRestaurantName: (name: string) => void;
  addItem: () => string;
  updateItem: (id: string, patch: Partial<Item>) => void;
  removeItem: (id: string) => void;
  addCharge: (type: ChargeType, amount?: number, label?: string) => string;
  updateCharge: (id: string, patch: Partial<Charge>) => void;
  removeCharge: (id: string) => void;
  /** Returns an error message, or null when the person was added. */
  addPerson: (name: string) => string | null;
  removePerson: (id: string) => void;
  setYou: (id: string | null) => void;
  toggleAssign: (itemId: string, personId: string) => void;
  toggleEveryone: (itemId: string) => void;
  /** Assign every item to everyone; returns the previous assignments for undo. */
  splitEverythingEqually: () => Assignments;
  setAssignments: (assignments: Assignments) => void;
  setRoundingMode: (mode: RoundingMode) => void;
  setPayer: (id: string | null) => void;
  reset: () => void;
}

const initial = () => ({
  imageDataUrl: null as string | null,
  hasBill: false,
  restaurantName: '',
  items: [] as Item[],
  charges: [] as Charge[],
  printedGrandTotal: null as number | null,
  warnings: [] as string[],
  people: [] as Person[],
  assignments: {} as Assignments,
  roundingMode: 'paise' as RoundingMode,
  youId: null as string | null,
  payerId: null as string | null,
  createdAt: Date.now(),
});

/** sessionStorage that never throws: if the photo makes it too big, save the bill without it. */
const safeSessionStorage: StateStorage = {
  getItem: (name) => {
    try {
      return sessionStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      sessionStorage.setItem(name, value);
    } catch {
      try {
        const parsed = JSON.parse(value) as { state?: Record<string, unknown> };
        if (parsed.state) parsed.state.imageDataUrl = null;
        sessionStorage.setItem(name, JSON.stringify(parsed));
      } catch {
        // storage unavailable: the bill just won't survive a refresh
      }
    }
  },
  removeItem: (name) => {
    try {
      sessionStorage.removeItem(name);
    } catch {
      // ignore
    }
  },
};

export const useBillStore = create<BillState>()(
  persist(
    (set, get) => ({
      ...initial(),

      startScan: (imageDataUrl) => set({ ...initial(), imageDataUrl, createdAt: Date.now() }),

      applyScan: (bill) =>
        set({
          hasBill: true,
          restaurantName: bill.restaurantName ?? '',
          items: bill.items,
          charges: bill.charges,
          printedGrandTotal: bill.grandTotal,
          warnings: bill.warnings,
          assignments: {},
        }),

      startManual: (imageDataUrl) =>
        set({ ...initial(), imageDataUrl: imageDataUrl ?? null, hasBill: true, createdAt: Date.now() }),

      setRestaurantName: (restaurantName) => set({ restaurantName }),

      addItem: () => {
        const id = newId('item');
        set({ items: [...get().items, { id, name: '', qty: 1, unitPrice: null, price: 0, confidence: 1 }] });
        return id;
      },
      updateItem: (id, patch) => set({ items: get().items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }),
      removeItem: (id) => {
        const assignments = { ...get().assignments };
        delete assignments[id];
        set({ items: get().items.filter((i) => i.id !== id), assignments });
      },

      addCharge: (type, amount = 0, label) => {
        const id = newId('charge');
        const signed = type === 'discount' ? -Math.abs(amount) : amount;
        set({ charges: [...get().charges, { id, label: label ?? CHARGE_LABELS[type], type, amount: signed }] });
        return id;
      },
      updateCharge: (id, patch) =>
        set({
          charges: get().charges.map((c) => {
            if (c.id !== id) return c;
            const next = { ...c, ...patch };
            // A discount always reduces the bill, however it was typed.
            if (next.type === 'discount') next.amount = -Math.abs(next.amount);
            return next;
          }),
        }),
      removeCharge: (id) => set({ charges: get().charges.filter((c) => c.id !== id) }),

      addPerson: (raw) => {
        const name = raw.trim().replace(/\s+/g, ' ');
        if (!name) return 'Type a name first.';
        const { people } = get();
        if (people.some((p) => p.name.toLowerCase() === name.toLowerCase())) return `${name} is already on the list.`;
        const used = new Set(people.map((p) => p.color));
        const color = AVATAR_COLORS.find((c) => !used.has(c)) ?? AVATAR_COLORS[people.length % AVATAR_COLORS.length]!;
        set({ people: [...people, { id: newId('person'), name, color }] });
        return null;
      },
      removePerson: (id) => {
        const { people, assignments, youId, payerId } = get();
        const next: Assignments = {};
        for (const [itemId, ids] of Object.entries(assignments)) next[itemId] = ids.filter((p) => p !== id);
        set({
          people: people.filter((p) => p.id !== id),
          assignments: next,
          youId: youId === id ? null : youId,
          payerId: payerId === id ? null : payerId,
        });
      },
      setYou: (youId) => set({ youId }),

      toggleAssign: (itemId, personId) => {
        const { assignments } = get();
        const cur = assignments[itemId] ?? [];
        const next = cur.includes(personId) ? cur.filter((p) => p !== personId) : [...cur, personId];
        set({ assignments: { ...assignments, [itemId]: next } });
      },
      toggleEveryone: (itemId) => {
        const { assignments, people } = get();
        const everyone = people.every((p) => (assignments[itemId] ?? []).includes(p.id));
        set({ assignments: { ...assignments, [itemId]: everyone ? [] : people.map((p) => p.id) } });
      },
      splitEverythingEqually: () => {
        const { items, people, assignments } = get();
        const ids = people.map((p) => p.id);
        set({ assignments: Object.fromEntries(items.map((i) => [i.id, [...ids]])) });
        return assignments;
      },
      setAssignments: (assignments) => set({ assignments }),

      setRoundingMode: (roundingMode) => set({ roundingMode }),
      setPayer: (payerId) => set({ payerId }),
      reset: () => set(initial()),
    }),
    {
      name: 'snapsplit.bill',
      storage: createJSONStorage(() => safeSessionStorage),
      partialize: (s) => ({
        imageDataUrl: s.imageDataUrl,
        hasBill: s.hasBill,
        restaurantName: s.restaurantName,
        items: s.items,
        charges: s.charges,
        printedGrandTotal: s.printedGrandTotal,
        warnings: s.warnings,
        people: s.people,
        assignments: s.assignments,
        roundingMode: s.roundingMode,
        youId: s.youId,
        payerId: s.payerId,
        createdAt: s.createdAt,
      }),
    },
  ),
);
