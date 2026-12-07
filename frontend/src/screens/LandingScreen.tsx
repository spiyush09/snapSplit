import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Download, Minus, Share } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, buttonClass } from '../components/Button';
import { ReceiptCard } from '../components/ReceiptCard';
import { Wordmark } from '../components/ScreenHeader';
import { installOffer, useInstall } from '../lib/install';
import { computeSplit } from '../lib/split';
import type { Assignments, Charge, ChargeType, Item, Person } from '../lib/types';
import { AVATAR_COLORS } from '../store/useBillStore';
import { useScanStarter } from './HomeScreen';
import { PersonReceipt } from './SummaryScreen';

/* The hero visual is the real split engine run on the Cafe Mocha sample bill (bill_cafe.expected.json). */
const item = (id: string, name: string, qty: number, unit: number): Item => ({
  id,
  name,
  qty,
  unitPrice: unit,
  price: qty * unit,
  confidence: 1,
});
const EXAMPLE_ITEMS: Item[] = [
  item('cold-coffee', 'Cold Coffee', 2, 18000),
  item('club', 'Veg Club Sandwich', 1, 22000),
  item('paneer', 'Paneer Tikka', 1, 32000),
  item('fries', 'Masala Fries', 1, 15000),
  item('brownie', 'Brownie with Ice Cream', 1, 19000),
];
const EXAMPLE_CHARGES: Charge[] = [
  { id: 'cgst', label: 'CGST 2.5%', type: 'tax', amount: 3100 },
  { id: 'sgst', label: 'SGST 2.5%', type: 'tax', amount: 3100 },
];
const EXAMPLE_PEOPLE: Person[] = [
  { id: 'rahul', name: 'Rahul', color: AVATAR_COLORS[0] as string },
  { id: 'priya', name: 'Priya', color: AVATAR_COLORS[1] as string },
];
const EXAMPLE_ASSIGNMENTS: Assignments = {
  'cold-coffee': ['rahul'],
  club: ['priya'],
  paneer: ['rahul', 'priya'],
  fries: ['rahul', 'priya'],
  brownie: ['priya'],
};
const EXAMPLE = computeSplit(EXAMPLE_ITEMS, EXAMPLE_CHARGES, EXAMPLE_PEOPLE, EXAMPLE_ASSIGNMENTS, 'paise');
const EXAMPLE_TYPES = new Map<string, ChargeType>(EXAMPLE_CHARGES.map((c) => [c.id, c.type]));

const STEPS = [
  { n: '01', color: 'text-accent', title: 'Snap the bill', body: 'OCR reads every item, CGST, SGST, service charge and round-off.' },
  { n: '02', color: 'text-coral', title: 'Tap who had what', body: 'Share items between any number of people.' },
  {
    n: '03',
    color: 'text-teal',
    title: 'Pay on UPI',
    body: 'Everyone gets their exact amount and a UPI link, and the split goes to WhatsApp.',
  },
];

/** Rows of the comparison: does SnapSplit / a payments app / a paid scanning app do it? */
const COMPARISON: { label: string; payments: boolean; scanners: boolean }[] = [
  { label: 'Item-level split', payments: false, scanners: true },
  { label: 'Reads Indian bills (GST, service charge)', payments: false, scanners: false },
  { label: 'Free, no login', payments: false, scanners: false },
  { label: 'UPI payment links', payments: true, scanners: false },
];

/** Fade up 16px once when scrolled into view. */
function Reveal({ children, className = '', as = 'section', ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' } & Record<string, unknown>) {
  const reduce = useReducedMotion();
  const Tag = as === 'div' ? motion.div : motion.section;
  return (
    <Tag
      className={className}
      initial={reduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

function Yes({ strong = false }: { strong?: boolean }) {
  return (
    <>
      <Check size={18} strokeWidth={2.5} className={strong ? 'text-success' : 'text-sub'} aria-hidden />
      <span className="sr-only">Yes</span>
    </>
  );
}

function No() {
  return (
    <>
      <Minus size={18} strokeWidth={2} className="text-mute" aria-hidden />
      <span className="sr-only">No</span>
    </>
  );
}

function InstallStrip() {
  const { event, installed, ios, install } = useInstall();
  const offer = installOffer({ event, installed, ios });
  if (!offer) return null;
  return (
    <Reveal aria-labelledby="install-heading" className="mt-20">
      <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="install-heading" className="text-lg font-semibold">
            Add SnapSplit to your home screen
          </h2>
          <p className="mt-1 text-sm text-sub">
            {offer === 'ios' ? 'Tap Share, then "Add to Home Screen".' : 'Opens full-screen, like an app. No store, no sign-up.'}
          </p>
        </div>
        {offer === 'prompt' ? (
          <Button icon={<Download size={18} strokeWidth={1.75} />} onClick={() => void install()} className="shrink-0">
            Install
          </Button>
        ) : (
          <Share size={22} strokeWidth={1.75} className="shrink-0 text-sky" aria-hidden />
        )}
      </div>
    </Reveal>
  );
}

export function LandingScreen() {
  const { onSample, busy } = useScanStarter();
  const [first, second] = EXAMPLE.shares;
  const [rahul, priya] = EXAMPLE_PEOPLE;

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 pb-10 md:px-8">
      <header className="flex h-16 items-center justify-between pt-2">
        <Wordmark />
        <Link to="/start" className={buttonClass('secondary', 'md', 'min-h-[44px] px-4 text-sm')}>
          Open app
        </Link>
      </header>

      <main>
        {/* Hero */}
        <section aria-labelledby="hero-heading" className="grid items-center gap-14 pt-12 lg:grid-cols-2 lg:gap-10 lg:pt-20">
          <div>
            <h1 id="hero-heading" className="h1">
              Split the bill.
              <br />
              <span className="text-accent">Not the friendship.</span>
            </h1>
            <p className="mt-5 max-w-md text-base text-sub md:text-lg">
              Snap a restaurant bill. Tap who had what. Everyone pays exactly their share — GST included.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link to="/start" className={buttonClass('primary', 'lg', 'sm:w-auto')}>
                Split a bill
              </Link>
              <Button variant="ghost" className="self-start px-1 sm:self-auto" disabled={busy} onClick={onSample} iconRight={<ArrowRight size={16} />}>
                Try a sample bill
              </Button>
            </div>
            <p className="mt-6 text-sm text-mute">Free. No login. Works in ₹ with UPI.</p>
          </div>

          <figure className="mx-auto w-full max-w-[440px]">
            <figcaption className="label mb-4">Example: Cafe Mocha, split between 2</figcaption>
            <div className="relative">
              {first && rahul && (
                <div className="w-[88%] -rotate-2">
                  <PersonReceipt share={first} person={rahul} youId={null} mode="paise" index={0} chargeTypes={EXAMPLE_TYPES} />
                </div>
              )}
              {second && priya && (
                <div className="relative -mt-1 ml-auto w-[88%] rotate-[2deg] shadow-[0_-12px_32px_rgba(0,0,0,0.55)]">
                  <PersonReceipt share={second} person={priya} youId={null} mode="paise" index={1} chargeTypes={EXAMPLE_TYPES} />
                </div>
              )}
            </div>
          </figure>
        </section>

        {/* How it works */}
        <Reveal aria-labelledby="how-heading" className="mt-24 lg:mt-32">
          <h2 id="how-heading" className="h2">
            How it works
          </h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="rounded-card border border-line bg-surface p-5">
                <span className={`num text-2xl font-bold ${s.color}`} aria-hidden>
                  {s.n}
                </span>
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-sub">{s.body}</p>
              </li>
            ))}
          </ol>
        </Reveal>

        {/* Why SnapSplit */}
        <Reveal aria-labelledby="why-heading" className="mt-24 lg:mt-32">
          <h2 id="why-heading" className="h2">
            Why <span className="text-coral">SnapSplit</span>
          </h2>
          <p className="mt-2 max-w-xl text-sub">Payments apps split the total. Scanning apps want a subscription. Dinner wants neither.</p>
          <ReceiptCard className="mt-8 overflow-x-auto px-4 pt-4 sm:px-6">
            <table className="w-full min-w-[320px] border-collapse text-left text-sm">
              <caption className="sr-only">SnapSplit compared with other ways to split a bill</caption>
              <thead>
                <tr className="dash border-0">
                  <th scope="col" className="w-[40%] pb-3 pr-2 align-bottom font-medium text-mute">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col" className="pb-3 pr-2 text-center align-bottom font-semibold text-accent">
                    SnapSplit
                  </th>
                  <th scope="col" className="pb-3 pr-2 text-center align-bottom text-xs font-medium text-sub">
                    Split the total in a payments app
                  </th>
                  <th scope="col" className="pb-3 text-center align-bottom text-xs font-medium text-sub">
                    Paid receipt-scanning apps
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-t border-dashed border-line">
                    <th scope="row" className="py-3 pr-2 font-normal text-ink">
                      {row.label}
                    </th>
                    <td className="py-3 pr-2">
                      <span className="flex justify-center">
                        <Yes strong />
                      </span>
                    </td>
                    <td className="py-3 pr-2">
                      <span className="flex justify-center">{row.payments ? <Yes /> : <No />}</span>
                    </td>
                    <td className="py-3">
                      <span className="flex justify-center">{row.scanners ? <Yes /> : <No />}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ReceiptCard>
        </Reveal>

        <InstallStrip />
      </main>

      <footer className="mt-24 flex flex-col gap-4 border-t border-dashed border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Wordmark />
          <p className="mt-1 text-sm text-sub">Built for splitting dinners in India.</p>
        </div>
        <Link to="/start" className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-sky hover:underline">
          Open app <ArrowRight size={14} aria-hidden />
        </Link>
      </footer>
    </div>
  );
}
