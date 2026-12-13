import { AnimatePresence } from 'framer-motion';
import { ArrowRight, Plus, Store } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner } from '../components/Banner';
import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { CHARGE_TYPES, ChargeRow, ItemRow } from '../components/ItemRow';
import { MoneyText } from '../components/MoneyText';
import { Dashed, Line } from '../components/ReceiptCard';
import { BillHeading, ScreenHeader } from '../components/ScreenHeader';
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
    <main className="app-workspace max-lg:pb-32">
      <ScreenHeader title="Check the items" step={1} back="/start" subtitle="Edit the dishes, quantities and charges before splitting." />

      <div className="workspace-grid">
        <div className="app-panel review-editor">
          <div className="restaurant-field">
            <Store size={21} aria-hidden />
            <label htmlFor="restaurant" className="sr-only">
              Restaurant name
            </label>
            <input
              id="restaurant"
              value={s.restaurantName}
              onChange={(e) => s.setRestaurantName(e.target.value)}
              placeholder="Restaurant name"
              className="inline-field text-xl font-semibold"
            />
          </div>

          {s.warnings.filter(message => !message.startsWith('Items and charges add up to')).map((message, index) => (
            <Banner key={index} className="mb-4">{message}</Banner>
          ))}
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

          <div className="edit-section">
            <h2 className="panel-title">Items <span className="count">{s.items.length}</span></h2>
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
            <Button variant="secondary" className="add-row" icon={<Plus size={16} />} onClick={() => setFocusId(s.addItem())}>
              Add item
            </Button>

            <Dashed className="my-4" />

            <h2 className="panel-title">Charges</h2>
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
              <Button variant="secondary" className="add-row" icon={<Plus size={16} />} onClick={() => setChoosingType(true)}>
                Add charge
              </Button>
            )}
          </div>
        </div>
        <aside className="grid gap-4 lg:sticky lg:top-6" aria-label="Bill details">
          <section className="bill-panel" aria-label="Bill totals">
            <BillHeading name={s.restaurantName} amount={total}>
              {s.items.length} {s.items.length === 1 ? 'item' : 'items'} · {s.charges.length} {s.charges.length === 1 ? 'charge' : 'charges'}
            </BillHeading>
            <div className="panel-body">
              <h2 className="panel-title mb-4">Bill totals</h2>
              <Line label="Subtotal" value={<MoneyText paise={subtotal} />} />
              {s.charges.map(({ id, label, amount }) => (
                <Line key={id} label={label || 'Charge'} value={<MoneyText paise={amount} />} />
              ))}
              <Dashed className="my-3" />
              <Line label={<strong className="text-ink">Bill total</strong>}
                value={<MoneyText paise={total} className="text-lg font-bold" />} />
            </div>
          </section>
          {s.imageDataUrl && (
            <details className="app-panel">
              <summary className="cursor-pointer text-sm font-medium">Original receipt</summary>
              <img src={s.imageDataUrl} alt="Original restaurant receipt" className="mx-auto mt-4 max-h-96 rounded-chip object-contain" />
            </details>
          )}
          <BottomBar>
            <Button size="lg" block disabled={s.items.length === 0} onClick={() => navigate('/people')}>
              Continue <span className="lg:hidden">· <MoneyText paise={total} /></span> <ArrowRight size={18} aria-hidden />
            </Button>
          </BottomBar>
        </aside>
      </div>
    </main>
  );
}
