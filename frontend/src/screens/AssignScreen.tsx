import { ArrowRight, Check, ReceiptIndianRupee, UsersRound } from 'lucide-react';
import { DishIcon } from '../components/DishIcon';
import { ScreenHeader, BillHeading } from '../components/ScreenHeader';
import { useMemo } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { MoneyText } from '../components/MoneyText';
import { Avatar } from '../components/Avatar';
import { PersonChip } from '../components/PersonChip';
import { useToast } from '../components/Toast';
import { formatINR, personLabel } from '../lib/format';
import { billTotalOf, runningTotals, unassignedItems } from '../lib/split';
import { useBillStore } from '../store/useBillStore';

export function AssignScreen() {
  const navigate = useNavigate();
  const { restaurantName, items, charges, people, assignments, youId, toggleAssign, toggleEveryone,
    splitEverythingEqually, setAssignments } = useBillStore();
  const toast = useToast(s => s.show);
  const totals = useMemo(() => runningTotals(items, charges, people, assignments), [items, charges, people, assignments]);
  const left = unassignedItems(items, assignments, people).length;
  const assigned = items.length - left;

  if (people.length < 2) return <Navigate to="/people" replace />;

  function onSplitEqually() {
    const previous = splitEverythingEqually();
    toast('Everything split equally.', { label: 'Undo', onClick: () => setAssignments(previous) });
  }

  return (
    <main className="app-workspace assign-page">
      <ScreenHeader title="Who had what?" step={3} back="/people" subtitle="Pick one or more people for each item." />

      <div className="assign-layout">
        <section className="assign-list" data-group={people.length > 3} aria-labelledby="bill-items">
          <div className="mobile-bill">
            <ReceiptIndianRupee size={20} aria-hidden />
            <span className="truncate">{restaurantName || 'Bill total'}</span>
            <MoneyText paise={billTotalOf(items, charges)} />
          </div>
          <div className="assign-toolbar">
            <h2 id="bill-items">Items <span>{items.length}</span></h2>
            <Button variant="secondary" icon={<UsersRound size={17} />} onClick={onSplitEqually}>
              Split everything equally
            </Button>
          </div>
          <ul>
            {items.map((item, i) => {
              const who = people.filter(p => assignments[item.id]?.includes(p.id));
              const name = item.name || `Item ${i + 1}`;
              return (
                <li key={item.id} className="assign-row">
                  <DishIcon name={name} />
                  <div className="dish-name">
                    <h3>{name} {item.qty > 1 && <small>×{item.qty}</small>}</h3>
                    <MoneyText paise={item.price} />
                    {who.length > 1 && <span className="per-share">
                      {item.price % who.length !== 0 && '≈ '}{formatINR(Math.round(item.price / who.length))} each
                    </span>}
                  </div>
                  <div className="dish-people" role="group" aria-label={name}>
                    {people.map((p, index) => (
                      <PersonChip key={p.id} person={{ name: p.name, index }} label={personLabel(p, youId)}
                        ariaLabel={`${p.name} had ${name}`} selected={who.includes(p)}
                        onToggle={() => toggleAssign(item.id, p.id)} />
                    ))}
                    <PersonChip label="All" ariaLabel={`Everyone had ${name}`} selected={who.length === people.length}
                      onToggle={() => toggleEveryone(item.id)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
        <aside className="assign-summary" aria-label="Split summary">
          <BillHeading name={restaurantName} amount={billTotalOf(items, charges)}>
            {people.length} people · {items.length} {items.length === 1 ? 'item' : 'items'}
          </BillHeading>
          <div className="live-split">
            <h2>Running totals</h2>
            <ul aria-label="Running totals">
              {people.map((person, index) => {
                const count = items.filter(item => assignments[item.id]?.includes(person.id)).length;
                return (
                  <li key={person.id}>
                    <Avatar name={person.name} index={index} />
                    <div className="min-w-0">
                      <p className="truncate">{personLabel(person, youId)}</p>
                      <small>{count} {count === 1 ? 'item' : 'items'}</small>
                    </div>
                    <MoneyText paise={totals[person.id] ?? 0} animateFrom="follow" />
                  </li>
                );
              })}
            </ul>
            <div className="assign-progress">
              <div aria-live="polite">
                {left ? <span>{left} {left === 1 ? 'item' : 'items'} left</span> :
                  <span className="text-success">All assigned <Check size={16} aria-hidden /></span>}
                <span>{assigned} / {items.length}</span>
              </div>
              <progress value={assigned} max={items.length || 1} aria-label="Items assigned" />
            </div>
            <Button size="lg" block disabled={left > 0} onClick={() => navigate('/summary')}>
              See the split <ArrowRight size={18} aria-hidden />
            </Button>
          </div>
        </aside>
      </div>
    </main>
  );
}
