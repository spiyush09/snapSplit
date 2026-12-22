import { useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Coffee, Download, ReceiptText, ScanLine, Share, ShieldCheck, CheckCheck, MousePointerClick, RotateCcw, UsersRound, Calculator, IndianRupee, Smartphone, UserCheck } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import cafeTable from '../assets/cafe-table.webp';
import { Button, buttonClass } from '../components/Button';
import { SelectionHighlight } from '../components/SelectionHighlight';
import { MoneyText } from '../components/MoneyText';
import { Dashed } from '../components/ReceiptCard';
import { Wordmark } from '../components/ScreenHeader';
import { SectionLink, SiteHeader } from '../components/SiteHeader';
import { formatINR } from '../lib/format';
import { installOffer, useInstall } from '../lib/install';
import { computeSplit } from '../lib/split';
import type { Assignments, Charge, Item, Person } from '../lib/types';
import { useScanStarter } from './HomeScreen';

// The example uses the same bill and split engine as the app.
const item = (id: string, name: string, qty: number, unit: number): Item => ({
  id,
  name,
  qty,
  unitPrice: unit,
  price: qty * unit,
  confidence: 1,
});
const FRIES = item('fries', 'Masala Fries', 1, 15000);
const EXAMPLE_ITEMS: Item[] = [
  item('cold-coffee', 'Cold Coffee', 2, 18000),
  item('club', 'Veg Club Sandwich', 1, 22000),
  item('paneer', 'Paneer Tikka', 1, 32000),
  FRIES,
  item('brownie', 'Brownie with Ice Cream', 1, 19000),
];
const EXAMPLE_CHARGES: Charge[] = [
  { id: 'cgst', label: 'CGST 2.5%', type: 'tax', amount: 3100 },
  { id: 'sgst', label: 'SGST 2.5%', type: 'tax', amount: 3100 },
];
const EXAMPLE_GST = EXAMPLE_CHARGES.reduce((sum, c) => sum + c.amount, 0);
const EXAMPLE_PEOPLE: Person[] = [
  { id: 'rahul', name: 'Rahul', color: '' },
  { id: 'priya', name: 'Priya', color: '' },
];
const EXAMPLE_ASSIGNMENTS: Assignments = {
  'cold-coffee': ['rahul'],
  club: ['priya'],
  paneer: ['rahul', 'priya'],
  fries: ['rahul', 'priya'],
  brownie: ['priya'],
};
const ITEM_SPLIT = computeSplit(EXAMPLE_ITEMS, EXAMPLE_CHARGES, EXAMPLE_PEOPLE, EXAMPLE_ASSIGNMENTS, 'paise');
const EQUAL_SPLIT = computeSplit(
  EXAMPLE_ITEMS,
  EXAMPLE_CHARGES,
  EXAMPLE_PEOPLE,
  Object.fromEntries(EXAMPLE_ITEMS.map(({ id }) => [id, EXAMPLE_PEOPLE.map((person) => person.id)])),
  'paise',
);

const WALKTHROUGH_ASSIGNMENTS: Assignments = {
  'cold-coffee': ['rahul', 'priya'],
  club: ['priya'],
  paneer: ['rahul'],
  fries: ['priya'],
  brownie: ['rahul', 'priya'],
};
const WALKTHROUGH_SPLIT = computeSplit(EXAMPLE_ITEMS, EXAMPLE_CHARGES, EXAMPLE_PEOPLE, WALKTHROUGH_ASSIGNMENTS, 'paise');

function ReceiptLine({ label, children, className = '' }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`receipt-line ${className}`}>
      <span>{label}</span>
      <span className="receipt-leader" aria-hidden />
      {children}
    </div>
  );
}

function ExampleChips({ people }: { people: string[] }) {
  return (
    <span className="example-chips">
      {people.map((id) => {
        const person = EXAMPLE_PEOPLE.find((entry) => entry.id === id)!;
        return (
          <span
            key={id}
            title={person.name}
            className="example-chip" data-person={id}
          >
            <span aria-hidden>{person.name[0]}</span>
            <span className="sr-only">{person.name}</span>
          </span>
        );
      })}
    </span>
  );
}

function leanReceipt(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== 'mouse') return;
  const stage = event.currentTarget;
  const bounds = stage.getBoundingClientRect();
  stage.style.setProperty('--receipt-x', `${((event.clientX - bounds.left) / bounds.width - 0.5) * 5}deg`);
  stage.style.setProperty('--receipt-y', `${((event.clientY - bounds.top) / bounds.height - 0.5) * -5}deg`);
}

function resetReceipt(event: PointerEvent<HTMLDivElement>) {
  event.currentTarget.style.removeProperty('--receipt-x');
  event.currentTarget.style.removeProperty('--receipt-y');
}

function ExampleSplit() {
  const [equal, setEqual] = useState(false);
  const reduce = useReducedMotion();
  const result = equal ? EQUAL_SPLIT : ITEM_SPLIT;
  const assignments = Object.fromEntries(EXAMPLE_ITEMS.map(({ id }) => [
    id, equal ? EXAMPLE_PEOPLE.map((person) => person.id) : EXAMPLE_ASSIGNMENTS[id]!,
  ]));


  return (
    <div className="hero-stage" onPointerMove={reduce ? undefined : leanReceipt} onPointerLeave={resetReceipt}>
      <div className="hero-example">
        <figure className="hero-receipt">
          <figcaption className="hero-receipt-header">
            <Coffee size={22} aria-hidden /><h2>Cafe Mocha</h2>
          </figcaption>
          <div className="hero-receipt-body">
            <ul className="space-y-2 text-sm">
              {EXAMPLE_ITEMS.map((item) => {
                const people = assignments[item.id]!;
                return (
                  <li key={item.id} className="hero-item">
                    <ReceiptLine className="receipt-assignment-line" label={<>{item.qty > 1 && `${item.qty} × `}{item.name}</>}>
                      <span className="receipt-assignees"><ExampleChips people={people} /></span>
                      <MoneyText paise={item.price} />
                    </ReceiptLine>
                  </li>
                );
              })}
            </ul>
            <Dashed className="my-2.5" />
            <div className="text-sm">
              <ReceiptLine label="GST (5%)"><MoneyText paise={EXAMPLE_GST} /></ReceiptLine>
              <ReceiptLine label="Total" className="receipt-total"><MoneyText paise={result.billTotal} /></ReceiptLine>
            </div>
          </div>
        <div className="hero-demo-bar">
          <div role="group" aria-label="Example split method" className="hero-mode">
            {[false, true].map((option) => (
              <button
                key={String(option)}
                type="button"
                className="selection-button"
                aria-pressed={equal === option}
                onClick={() => setEqual(option)}
              >
                {equal === option && <SelectionHighlight group="example-method" />}
                <Check size={13} aria-hidden />
                {option ? 'Equally' : 'By item'}
              </button>
            ))}
          </div>
        </div>
        </figure>
        <svg className="split-arrows" viewBox="0 0 400 80" fill="none" aria-hidden>
          <path pathLength="1" d="M155 6Q148 41 84 59m13-17L81 60l23 5" />
          <path pathLength="1" d="M245 6q7 35 71 53m-13-17 16 18-23 5" />
        </svg>
        <ul aria-label="Example shares" aria-live="polite" className="hero-shares">
          {result.shares.map(({ personId, total }, index) => (
            <li key={personId}>
              <ExampleChips people={[personId]} />
              <div className="min-w-0">
                <p className="hero-share-name">{EXAMPLE_PEOPLE[index]?.name}</p>
                <p className="hero-share-total"><MoneyText paise={total} animateFrom="follow" /></p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function StepArrow() {
  return (
    <svg className="step-arrow" viewBox="0 0 84 48" fill="none" aria-hidden>
      <path pathLength="1" d="M4 36Q36 -12 79 28M58 27L79 29L74 9" />
    </svg>
  );
}

function HowItWorks() {
  const [choice, setChoice] = useState('priya');
  const fries = choice === 'both' ? EXAMPLE_PEOPLE.map(({ id }) => id) : [choice];
  const split = computeSplit(EXAMPLE_ITEMS, EXAMPLE_CHARGES, EXAMPLE_PEOPLE,
    { ...WALKTHROUGH_ASSIGNMENTS, fries }, 'paise');
  const reduce = useReducedMotion();

  const steps = useRef<HTMLOListElement>(null);
  const [scan, setScan] = useState(0);

  useEffect(() => {
    if (reduce || !steps.current || typeof IntersectionObserver === 'undefined') return;
    // Trigger each scene separately so stacked cards animate as they scroll into view.
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.intersectionRatio < 0.45) continue;
        entry.target.classList.add('scene-visible');
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.45 });
    steps.current.querySelectorAll('.step-scene').forEach(scene => observer.observe(scene));
    return () => observer.disconnect();
  }, [reduce]);

  return (
    <section id="how-it-works" tabIndex={-1} className="site-container walkthrough" aria-labelledby="how-heading">
      <h2 id="how-heading" className="landing-section-title">
        How it works
        <svg viewBox="0 0 48 50" aria-hidden>
          <path d="M5 26L12 4M17 31L37 13M23 43L44 40" />
        </svg>
      </h2>
      <ol ref={steps} className="steps" role="list">
        <li>
          <div className="step-scene scan-scene">
            <div key={scan} className="scan-frame" aria-hidden>
              <div className="scan-slip perforated">
                <strong>Cafe Mocha</strong>
                <Dashed className="my-2" />
                {EXAMPLE_ITEMS.map(({ id, name, price, qty }) => (
                  <ReceiptLine key={id} label={id === 'brownie' ? 'Brownie' : qty > 1 ? `${qty} × ${name}` : name}>
                    <MoneyText paise={price} mode="rupee" />
                  </ReceiptLine>
                ))}
                <ReceiptLine label="GST"><MoneyText paise={EXAMPLE_GST} mode="rupee" /></ReceiptLine>
                <Dashed className="my-2" />
                <ReceiptLine label="Total" className="font-bold"><MoneyText paise={split.billTotal} mode="rupee" /></ReceiptLine>
              </div>
              <span className="scan-beam" />
            </div>
            {!reduce && (
              <button type="button" className="replay-scan" aria-label="Replay receipt scan"
                title="Replay receipt scan" onClick={() => setScan(value => value + 1)}>
                <RotateCcw size={17} aria-hidden />
              </button>
            )}
          </div>
          <StepArrow />
          <h3><span>1</span>Scan the bill</h3>
          <p>Snap a photo or upload a receipt. Check the items, prices and GST.</p>
        </li>
        <li>
          <div className="step-scene assign-scene">
            <div className="dish-picker" role="group" aria-labelledby="dish-question">
              <span className="try-label"><MousePointerClick size={15} aria-hidden /> Try it</span>
              <strong id="dish-question">Who had the fries?</strong>
              <div className="dish-options">
                {[...EXAMPLE_PEOPLE, { id: 'both', name: 'Both' }].map(({ id, name }) => (
                  <button key={id} type="button" className="selection-button" aria-pressed={choice === id} onClick={() => setChoice(id)}>
                    {choice === id && <SelectionHighlight group="example-dish" />}
                    {id === 'both' ? <UsersRound size={22} aria-hidden /> :
                      <span aria-hidden><ExampleChips people={[id]} /></span>}
                    {name}
                    {choice === id && <Check className="dish-check" size={17} aria-hidden />}
                  </button>
                ))}
              </div>
              <div key={choice} className="dish-price">
                {formatINR(FRIES.price / fries.length, 'rupee')} {choice === 'both' ? 'each' : 'for ' + EXAMPLE_PEOPLE.find(person => person.id === choice)?.name} before GST
              </div>
            </div>
          </div>
          <StepArrow />
          <h3><span>2</span>Pick who had what</h3>
          <p>Tap a name or share a dish. Try changing who had the fries to see the totals update.</p>
        </li>
        <li>
          <div className="step-scene share-scene">
            <div className="split-message">
              <strong><Coffee size={18} aria-hidden /> Cafe Mocha</strong>
              <ul aria-label="Sample split with GST" aria-live="polite" aria-atomic="true">
                {split.shares.map(({ personId, total }, index) => (
                  <li key={personId}>
                    <span aria-hidden><ExampleChips people={[personId]} /></span>
                    {EXAMPLE_PEOPLE[index]?.name}
                    <MoneyText paise={total} animateFrom="follow" />
                  </li>
                ))}
              </ul>
              <div key={choice} className="message-status">GST included <CheckCheck size={17} aria-hidden /></div>
            </div>
          </div>
          <h3><span>3</span>Share the split</h3>
          <p>Send everyone their share on WhatsApp with a UPI link for the exact amount.</p>
        </li>
      </ol>
    </section>
  );
}

function Details() {
  const [rahul, priya] = WALKTHROUGH_SPLIT.shares;
  return (
    <section id="features" tabIndex={-1} className="site-container landing-section details-section" aria-labelledby="details-heading">
      <h2 id="details-heading" className="landing-section-title">Features</h2>
      <div className="details-grid">
        <article className="detail">
          <Calculator className="feature-icon" aria-hidden />
          <h3>GST the right way</h3>
          <p>CGST and SGST are divided in proportion to what each person ordered.</p>
          <div className="detail-receipt perforated text-sm">
            {EXAMPLE_CHARGES.map(({ id, label, amount }, index) => (
              <div key={id} className="detail-tax">
                <ReceiptLine label={label}><MoneyText paise={amount} className="font-bold" /></ReceiptLine>
                <div className="flex flex-wrap justify-between gap-x-3 text-xs text-sub">
                  <span>Rahul <MoneyText paise={rahul!.charges[index]!.amount} /></span>
                  <span>Priya <MoneyText paise={priya!.charges[index]!.amount} /></span>
                </div>
              </div>
            ))}
          </div>
        </article>
        <article className="detail">
          <IndianRupee className="feature-icon" aria-hidden />
          <h3>Down to the paisa</h3>
          <p>Keep the exact amount or round to rupees with the adjustment shown.</p>
          <div className="detail-receipt perforated">
            <MoneyText paise={rahul!.total} className="block text-right text-3xl font-extrabold" />
            <Dashed className="my-2" />
            <p className="text-right text-sm text-sub">Round off <MoneyText paise={24} /> to Priya</p>
          </div>
        </article>
        <article className="detail">
          <Smartphone className="feature-icon" aria-hidden />
          <h3>UPI in one tap</h3>
          <p>Share a payment link with the amount already filled in.</p>
          <div>
            <span className="payment-preview">Pay {formatINR(rahul!.total)}</span>
            <p className="mt-2 text-xs text-sub">BHIM, Google Pay, PhonePe, Paytm</p>
          </div>
        </article>
        <article className="detail">
          <UserCheck className="feature-icon" aria-hidden />
          <h3>No sign-up</h3>
          <p>Start a split right away without creating an account.</p>
          <p className="text-2xl font-bold text-ink sm:text-3xl">Open the link. Split. Done.</p>
        </article>
      </div>
    </section>
  );
}

function InstallStrip() {
  const { event, installed, ios, install } = useInstall();
  const offer = installOffer({ event, installed, ios });
  if (!offer) return null;

  return (
    <section aria-labelledby="install-heading" className="app-panel mt-8 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 id="install-heading" className="text-lg font-semibold">Add SnapSplit to your home screen</h2>
        {offer === 'ios' && <p className="mt-1 text-sm text-sub">Tap Share, then “Add to Home Screen”.</p>}
      </div>
      {offer === 'prompt' ? (
        <Button variant="secondary" icon={<Download size={18} />} onClick={() => void install()}>Install</Button>
      ) : (
        <Share size={22} className="text-sub" aria-hidden />
      )}
    </section>
  );
}

export function LandingScreen() {
  const { onSample, busy } = useScanStarter();

  return (
    <>
      <SiteHeader landing />
      <main>
        <section aria-labelledby="hero-heading" className="site-container landing-hero">
          <div className="hero-copy">
            <h1 id="hero-heading" className="hero-title">
              Split the bill.<br />
              Skip the <span>math.<svg aria-hidden viewBox="0 0 200 22" preserveAspectRatio="none">
                <path d="M3 16Q85 -5 195 8Q203 10 195 14Q101 8 6 22Q-2 22 3 16" />
              </svg></span>
            </h1>
            <p className="hero-description">
              Scan your restaurant bill, tap who had what, and share exactly what everyone owes. GST included.
            </p>
            <div className="hero-actions">
              <Link to="/start" className={buttonClass('primary', 'lg')}>
                <ScanLine size={21} aria-hidden /> Split a bill <ArrowRight size={19} aria-hidden />
              </Link>
              <Button variant="secondary" size="lg" icon={<ReceiptText size={19} aria-hidden />} disabled={busy} onClick={onSample}>
                Try a sample bill
              </Button>
            </div>
            <p className="hero-note"><ShieldCheck size={17} aria-hidden /> Free to use <span>•</span> No sign-up required</p>
          </div>
          <ExampleSplit />
        </section>

        <HowItWorks />
        <Details />
        <div className="site-container landing-install"><InstallStrip /></div>
        <section className="closing-cta" aria-labelledby="closing-heading">
          <img className="closing-photo" src={cafeTable} alt="" loading="lazy" />
          <div className="site-container">
            <h2 id="closing-heading">Next time the bill comes, you're ready.</h2>
            <Link to="/start" className={buttonClass('primary', 'lg', 'mt-7')}>
              Split a bill
            </Link>
          </div>
        </section>
      </main>

      <footer className="site-container landing-footer">
        <div className="landing-footer-top">
          <Link to="/" aria-label="SnapSplit home"><Wordmark markHeight={28} /></Link>
          <nav aria-label="Footer navigation" className="landing-footer-links">
            <SectionLink id="how-it-works">How it works</SectionLink>
            <button type="button" disabled={busy} onClick={onSample}>Try a sample bill</button>
            <Link to="/start">Split a bill</Link>
          </nav>
        </div>
        <p className="border-t border-line py-5 text-sm text-sub">Made for restaurant bills in India.</p>
      </footer>
    </>
  );
}
