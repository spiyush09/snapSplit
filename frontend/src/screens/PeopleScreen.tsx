import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Plus, UsersRound, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { SelectionHighlight } from '../components/SelectionHighlight';
import { billTotalOf } from '../lib/split';
import { MoneyText } from '../components/MoneyText';
import { BottomBar } from '../components/BottomBar';
import { Button, IconButton } from '../components/Button';
import { BillHeading, ScreenHeader } from '../components/ScreenHeader';
import { loadRecentNames, rememberNames } from '../lib/storage';
import { useBillStore } from '../store/useBillStore';

export function PeopleScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { items, charges, restaurantName, people, youId, addPerson, removePerson, setYou } = useBillStore();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recent = useMemo(() => loadRecentNames(), []);

  const taken = new Set(people.map((p) => p.name.toLowerCase()));
  const suggestions = recent.filter((n) => !taken.has(n.toLowerCase()));

  const add = (raw: string) => {
    const problem = addPerson(raw);
    setError(problem);
    if (!problem) setName('');
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    add(name);
    inputRef.current?.focus();
  };

  const total = billTotalOf(items, charges);

  return (
    <main className="app-workspace max-lg:pb-36">
      <ScreenHeader title="Who's splitting?" step={2} back="/review" subtitle="Add everyone sharing this bill, including yourself." />

      <div className="workspace-grid">
        <section className="app-panel people-editor" aria-labelledby="add-people-heading">
          <h2 id="add-people-heading" className="panel-title mb-4">Add people</h2>
          <form onSubmit={onSubmit} className="flex gap-2" noValidate>
            <label htmlFor="person-name" className="sr-only">
              Name
            </label>
            <input
              id="person-name"
              ref={inputRef}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder="Add a name"
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="done"
              maxLength={30}
              aria-invalid={error !== null}
              aria-describedby={error ? 'person-error' : undefined}
              className="field min-w-0 flex-1"
            />
            <IconButton type="submit" label="Add person" className="add-person">
              <Plus size={20} />
            </IconButton>
          </form>
          {error && (
            <p id="person-error" role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}

          {suggestions.length > 0 && (
            <section className="mt-6" aria-labelledby="recent-names">
              <h2 id="recent-names" className="label mb-2">
                Recent
              </h2>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => add(n)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-chip border border-dashed border-line px-3 text-sm text-sub transition-colors hover:border-accent hover:text-ink"
                  >
                    <Plus size={14} aria-hidden />
                    {n}
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="table-members" aria-labelledby="people-heading">
            <h2 id="people-heading" className="panel-title mb-4">At this table <span className="count">{people.length}</span></h2>
            {people.length === 0 ? (
              <div className="empty-table">
                <UsersRound size={30} aria-hidden />
                <p>Start with your name, then add your friends.</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {people.map((p, i) => (
                    <motion.li
                      key={p.id}
                      layout={!reduce}
                      initial={reduce ? false : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      transition={{ duration: 0.18, delay: reduce ? 0 : Math.min(i, 10) * 0.03 }}
                      className="flex min-h-[64px] items-center gap-3 border-b border-line py-2 last:border-0"
                    >
                      <Avatar name={p.name} index={i} />
                      <span className="min-w-0 flex-1 truncate text-lg font-medium">
                        {p.name}
                      </span>
                      <button
                        type="button"
                        aria-label={`Mark ${p.name} as you`}
                        aria-pressed={youId === p.id}
                        onClick={() => setYou(youId === p.id ? null : p.id)}
                        className="selection-button min-h-[44px] min-w-16 rounded-chip bg-surface-2 px-3 text-sm font-medium text-sub hover:text-ink"
                      >
                        {youId === p.id && <SelectionHighlight group="you" />}
                        {youId === p.id ? 'You' : 'Me?'}
                      </button>
                      <IconButton label={`Remove ${p.name}`} tone="danger" onClick={() => removePerson(p.id)}>
                        <X size={16} />
                      </IconButton>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            )}
          </section>
        </section>
        <aside className="bill-panel">
          <BillHeading name={restaurantName} amount={total}>
            {items.length} {items.length === 1 ? 'item' : 'items'} · {people.length} {people.length === 1 ? 'person' : 'people'}
          </BillHeading>
          <div className="panel-body">
            <h2 className="panel-title">Your group</h2>
            {people.length < 2 ? (
              <p className="my-4 text-sub">Add at least 2 people to split the bill.</p>
            ) : (
              <div className="my-5">
                <div className="group-avatars">
                  {people.map((person, index) => <Avatar key={person.id} name={person.name} index={index} />)}
                </div>
                <p className="mt-4 text-sm text-sub">If split equally</p>
                <p className="text-xl font-bold">
                  {total % people.length !== 0 && '≈ '}<MoneyText paise={Math.round(total / people.length)} animateFrom="follow" /> each
                </p>
              </div>
            )}
            <BottomBar>
              <Button
                size="lg"
                block
                disabled={people.length < 2}
                onClick={() => {
                  rememberNames(people.map((p) => p.name));
                  navigate('/assign');
                }}
              >
                Continue <ArrowRight size={18} aria-hidden />
              </Button>
            </BottomBar>
          </div>
        </aside>
      </div>
    </main>
  );
}
