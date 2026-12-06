import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Users } from 'lucide-react';
import { useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomBar } from '../components/BottomBar';
import { Button } from '../components/Button';
import { MoneyText } from '../components/MoneyText';
import { PersonChip } from '../components/PersonChip';
import { ScreenHeader } from '../components/ScreenHeader';
import { useToast } from '../components/Toast';
import { formatINR, personLabel } from '../lib/format';
import { allocate, runningTotals, unassignedItems } from '../lib/split';
import { useBillStore } from '../store/useBillStore';

export function AssignScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { items, charges, people, assignments, youId, toggleAssign, toggleEveryone, splitEverythingEqually, setAssignments } =
    useBillStore();
  const toast = useToast((s) => s.show);

  const totals = useMemo(() => runningTotals(items, charges, people, assignments), [items, charges, people, assignments]);
  const left = useMemo(() => unassignedItems(items, assignments, people).length, [items, assignments, people]);

  if (people.length < 2) return <Navigate to="/people" replace />;

  const onSplitEqually = () => {
    const previous = splitEverythingEqually();
    toast('Everything split equally.', { label: 'Undo', onClick: () => setAssignments(previous) });
  };

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-56">
      <ScreenHeader title="Who had what?" step={3} back="/people" />

      <Button variant="secondary" block icon={<Users size={18} strokeWidth={1.75} />} onClick={onSplitEqually} className="mb-5">
        Split everything equally
      </Button>

      <ul className="flex flex-col gap-3">
        {items.map((item, i) => {
          const who = (assignments[item.id] ?? []).filter((id) => people.some((p) => p.id === id));
          const everyone = who.length === people.length;
          const share = who.length > 1 ? Math.max(...allocate(item.price, who.map(() => 1))) : 0;
          return (
            <motion.li
              key={item.id}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: reduce ? 0 : Math.min(i, 12) * 0.03 }}
              className={`rounded-card border border-line bg-surface p-4 ${who.length === 0 ? 'border-l-accent' : ''}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 font-medium">
                  {item.name || `Item ${i + 1}`}
                  {item.qty > 1 && <span className="num ml-2 text-sm text-mute">×{item.qty}</span>}
                </p>
                <MoneyText paise={item.price} className="shrink-0" />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {people.map((p) => (
                  <PersonChip
                    key={p.id}
                    label={personLabel(p, youId)}
                    ariaLabel={`${p.name} had ${item.name || `item ${i + 1}`}`}
                    selected={who.includes(p.id)}
                    onToggle={() => toggleAssign(item.id, p.id)}
                  />
                ))}
                <PersonChip
                  label="All"
                  ariaLabel={`Everyone had ${item.name || `item ${i + 1}`}`}
                  selected={everyone}
                  onToggle={() => toggleEveryone(item.id)}
                />
              </div>
              {who.length > 1 && (
                <p className="num mt-2 text-sm text-mute">
                  ÷ {who.length} · {formatINR(share)} each
                </p>
              )}
            </motion.li>
          );
        })}
      </ul>

      <BottomBar>
        <div className="-mx-5 mb-3 flex gap-4 overflow-x-auto px-5 pb-1" aria-label="Running totals">
          {people.map((p) => (
            <div key={p.id} className="flex shrink-0 items-center gap-2">
              <Avatar name={p.name} color={p.color} size={28} />
              <span className="sr-only">{personLabel(p, youId)}</span>
              <MoneyText paise={totals[p.id] ?? 0} animateFrom="follow" className="text-sm" />
            </div>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm" aria-live="polite">
            {left === 0 ? (
              <span className="inline-flex items-center gap-1.5 text-success">
                All assigned <Check size={16} strokeWidth={2.5} aria-hidden />
              </span>
            ) : (
              <span className="text-sub">
                <span className="num text-accent">{left}</span> {left === 1 ? 'item' : 'items'} left
              </span>
            )}
          </p>
          <Button size="lg" disabled={left > 0} onClick={() => navigate('/summary')} iconRight={<ArrowRight size={18} />}>
            See the split
          </Button>
        </div>
      </BottomBar>
    </main>
  );
}
