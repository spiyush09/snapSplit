import { AnimatePresence } from 'framer-motion';
import { ArrowRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner } from '../components/Banner';
import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { CHARGE_TYPES, ChargeRow, ItemRow } from '../components/ItemRow';
import { MoneyText } from '../components/MoneyText';
import { Dashed, Line, ReceiptCard } from '../components/ReceiptCard';
import { ScreenHeader } from '../components/ScreenHeader';
import { formatINR } from '../lib/format';
import { billTotalOf } from '../lib/split';
import type { ChargeType } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

const MISMATCH_TOLERANCE = 100; // ₹1

export function ReviewScreen() {
  const navigate = useNavigate();
  const s = useBillStore();
  const [focusId, setFocusId] = useState<string | null>(null);
  const [choosingType, setChoosingType] = useState(false);

  const subtotal = s.items.reduce((a, i) => a + i.price, 0);
  const total = billTotalOf(s.items, s.charges);
  const printed = s.printedGrandTotal;
  const mismatch = printed !== null && Math.abs(total - printed) > MISMATCH_TOLERANCE;

  const addCharge = (type: ChargeType) => {
    setFocusId(s.addCharge(type));
    setChoosingType(false);
  };

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-40">
      <ScreenHeader title="Check the items" step={1} back="/start" />

      <label htmlFor="restaurant" className="sr-only">
        Restaurant name
      </label>
      <input
        id="restaurant"
        value={s.restaurantName}
        onChange={(e) => s.setRestaurantName(e.target.value)}
        placeholder="Restaurant name"
        className="inline-field -ml-2 mb-4 text-xl font-semibold"
      />

      {mismatch && printed !== null && (
        <Banner className="mb-4">
          <p>Doesn't match the printed total ({formatINR(printed)}). Check for a missed or misread item.</p>
          <Button
            variant="secondary"
            className="mt-3"
            onClick={() => setFocusId(s.addCharge('other', printed - total, 'Adjustment'))}
          >
            Use printed total
          </Button>
        </Banner>
      )}

      <ReceiptCard className="px-5 pt-4">
        <h2 className="label mb-1">Items</h2>
        {s.items.length === 0 && <p className="py-4 text-sub">No items yet. Add what's on the bill.</p>}
        <ul>
          <AnimatePresence initial={false}>
            {s.items.map((item, i) => (
              <ItemRow
                key={item.id}
                item={item}
                index={i}
                autoFocus={item.id === focusId}
                onChange={(patch) => s.updateItem(item.id, patch)}
                onDelete={() => s.removeItem(item.id)}
              />
            ))}
          </AnimatePresence>
        </ul>
        <Button variant="ghost" className="-ml-1 px-1" icon={<Plus size={16} />} onClick={() => setFocusId(s.addItem())}>
          Add item
        </Button>

        <Dashed className="my-4" />

        <h2 className="label mb-1">Charges</h2>
        {s.charges.length === 0 && <p className="py-2 text-sm text-mute">No taxes or charges.</p>}
        <ul>
          <AnimatePresence initial={false}>
            {s.charges.map((charge, i) => (
              <ChargeRow
                key={charge.id}
                charge={charge}
                index={i}
                autoFocus={charge.id === focusId}
                onChange={(patch) => s.updateCharge(charge.id, patch)}
                onDelete={() => s.removeCharge(charge.id)}
              />
            ))}
          </AnimatePresence>
        </ul>
        {choosingType ? (
          <div className="flex flex-wrap gap-2 py-2" role="group" aria-label="Charge type">
            {CHARGE_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => addCharge(t.value)}
                className="min-h-[44px] rounded-chip bg-surface-2 px-3 text-sm text-sub hover:text-ink"
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <Button variant="ghost" className="-ml-1 px-1" icon={<Plus size={16} />} onClick={() => setChoosingType(true)}>
            Add charge
          </Button>
        )}

        <Dashed className="my-4" />

        <Line label="Subtotal" value={<MoneyText paise={subtotal} />} />
        <Line
          className="mt-2"
          label={<span className="font-semibold text-ink">Bill total</span>}
          value={<MoneyText paise={total} className="text-2xl font-bold text-accent" />}
        />
      </ReceiptCard>

      <BottomBar>
        <Button size="lg" block disabled={s.items.length === 0} onClick={() => navigate('/people')} iconRight={<ArrowRight size={18} />}>
          Continue
        </Button>
      </BottomBar>
    </main>
  );
}
