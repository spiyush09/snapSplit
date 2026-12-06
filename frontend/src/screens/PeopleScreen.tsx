import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { BottomBar } from '../components/BottomBar';
import { Button, IconButton } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { loadRecentNames, rememberNames } from '../lib/storage';
import { useBillStore } from '../store/useBillStore';

export function PeopleScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { people, youId, addPerson, removePerson, setYou } = useBillStore();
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

  const first = people[0];

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-40">
      <ScreenHeader title="Who's splitting?" step={2} back="/review" />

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
          className="field flex-1"
        />
        <IconButton type="submit" label="Add person" tone="accent" className="h-12 w-12">
          <Plus size={20} strokeWidth={2.25} />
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
                <Plus size={14} strokeWidth={2} aria-hidden />
                {n}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mt-8" aria-label="People splitting this bill">
        {people.length === 0 ? (
          <p className="border-t border-dashed border-line pt-4 text-sub">Nobody yet. Start with yourself.</p>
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
                  className="flex min-h-[64px] items-center gap-3 rounded-card border border-line bg-surface py-2 pl-3 pr-1"
                >
                  <Avatar name={p.name} color={p.color} size={40} />
                  <span className="min-w-0 flex-1 truncate text-lg font-medium">
                    {p.name}
                    {p.id === youId && <span className="ml-1.5 text-sm font-normal text-sub">(you)</span>}
                  </span>
                  {first && p.id === first.id && (
                    <button
                      type="button"
                      aria-pressed={youId === p.id}
                      onClick={() => setYou(youId === p.id ? null : p.id)}
                      className={`min-h-[44px] rounded-chip px-3 text-sm font-medium transition-colors ${
                        youId === p.id ? 'bg-accent text-on-accent' : 'bg-surface-2 text-sub hover:text-ink'
                      }`}
                    >
                      you?
                    </button>
                  )}
                  <IconButton label={`Remove ${p.name}`} tone="danger" onClick={() => removePerson(p.id)}>
                    <X size={16} strokeWidth={2} />
                  </IconButton>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>

      <BottomBar>
        {people.length < 2 && <p className="mb-2 text-sm text-sub">Add at least 2 people</p>}
        <Button
          size="lg"
          block
          disabled={people.length < 2}
          onClick={() => {
            rememberNames(people.map((p) => p.name));
            navigate('/assign');
          }}
          iconRight={<ArrowRight size={18} />}
        >
          Continue
        </Button>
      </BottomBar>
    </main>
  );
}
