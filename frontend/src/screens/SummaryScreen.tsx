import { motion, useReducedMotion } from 'framer-motion';
import { Check, Copy, Download, MessageCircle, RotateCcw } from 'lucide-react';
import QRCode from 'qrcode';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Avatar } from '../components/Avatar';
import { Button, buttonClass } from '../components/Button';
import { MoneyText } from '../components/MoneyText';
import { Dashed, ReceiptCard } from '../components/ReceiptCard';
import { ScreenHeader, Wordmark } from '../components/ScreenHeader';
import { useToast } from '../components/Toast';
import { formatINR, formatShortDateTime, fractionGlyph, isoDate, personLabel } from '../lib/format';
import { copyText, isValidUpiId, summaryText, upiLink, whatsappUrl } from '../lib/share';
import { computeSplit, unassignedItems } from '../lib/split';
import { getHistoryEntry, loadUpiId, saveHistoryEntry, saveUpiId } from '../lib/storage';
import type { Charge, ChargeType, HistoryEntry, Person, PersonShare, RoundingMode, SplitResult } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

export function SummaryScreen() {
  const [params] = useSearchParams();
  const historyId = params.get('history');
  if (historyId) {
    const entry = getHistoryEntry(historyId);
    return entry ? <SavedSummary entry={entry} /> : <Navigate to="/start" replace />;
  }
  return <LiveSummary />;
}

/** The split being worked on now: editable rounding, payer, UPI; can be saved. */
function LiveSummary() {
  const navigate = useNavigate();
  const s = useBillStore();
  const toast = useToast((t) => t.show);
  const [payerUpi, setPayerUpi] = useState(() => loadUpiId());
  const result = useMemo(
    () => computeSplit(s.items, s.charges, s.people, s.assignments, s.roundingMode),
    [s.items, s.charges, s.people, s.assignments, s.roundingMode],
  );
  const payerId = s.payerId ?? s.youId;

  if (!s.hasBill) return <Navigate to="/start" replace />;
  if (s.people.length < 2 || unassignedItems(s.items, s.assignments, s.people).length > 0) return <Navigate to="/assign" replace />;

  const save = () => {
    const entry: HistoryEntry = {
      id: `split_${s.createdAt.toString(36)}`,
      createdAt: s.createdAt,
      restaurantName: s.restaurantName.trim() || null,
      items: s.items,
      charges: s.charges,
      people: s.people,
      assignments: s.assignments,
      roundingMode: s.roundingMode,
      youId: s.youId,
      payerId,
      payerUpi: isValidUpiId(payerUpi) ? payerUpi.trim() : '',
      result,
    };
    saveHistoryEntry(entry);
    s.reset();
    toast('Saved. Start the next one.');
    navigate('/start', { replace: true });
  };

  return (
    <SummaryBody
      result={result}
      people={s.people}
      charges={s.charges}
      youId={s.youId}
      restaurantName={s.restaurantName.trim() || null}
      createdAt={s.createdAt}
      payerId={payerId}
      payerUpi={payerUpi}
      onPayer={s.setPayer}
      onPayerUpi={(v) => {
        setPayerUpi(v);
        if (isValidUpiId(v)) saveUpiId(v);
      }}
      onRoundingMode={s.setRoundingMode}
      onSave={save}
    />
  );
}

/** A split from history: read-only. */
function SavedSummary({ entry }: { entry: HistoryEntry }) {
  return (
    <SummaryBody
      result={entry.result}
      people={entry.people}
      charges={entry.charges}
      youId={entry.youId}
      restaurantName={entry.restaurantName}
      createdAt={entry.createdAt}
      payerId={entry.payerId}
      payerUpi={entry.payerUpi}
    />
  );
}

interface BodyProps {
  result: SplitResult;
  people: Person[];
  /** The bill's charges, to colour each charge line by its type. */
  charges: Charge[];
  youId: string | null;
  restaurantName: string | null;
  createdAt: number;
  payerId: string | null;
  payerUpi: string;
  /** Present only for the live split; a saved split is read-only. */
  onPayer?: (id: string) => void;
  onPayerUpi?: (upi: string) => void;
  onRoundingMode?: (mode: RoundingMode) => void;
  onSave?: () => void;
}

function SummaryBody(props: BodyProps) {
  const { result, people, youId, restaurantName, createdAt, payerId, payerUpi } = props;
  const readOnly = !props.onSave;
  const mode = result.roundingMode;
  const toast = useToast((t) => t.show);
  const exportRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  const byId = new Map(people.map((p) => [p.id, p]));
  const chargeTypes = new Map<string, ChargeType>(props.charges.map((c) => [c.id, c.type]));
  chargeTypes.set('rounding', 'roundoff');
  const sumOfTotals = result.shares.reduce((a, sh) => a + sh.total, 0);
  const exactTotal = result.billTotal;
  const roundedAway = mode === 'rupee' && sumOfTotals !== exactTotal;
  const payer = payerId ? byId.get(payerId) : undefined;
  const upiOk = isValidUpiId(payerUpi);
  const text = summaryText({ restaurantName, people, result, youId, payerId, payerUpi });

  const onCopy = async () => {
    if (await copyText(text)) toast('Copied. Go collect.');
    else toast("Couldn't copy. Long-press to select instead.");
  };

  const onDownload = async () => {
    const node = exportRef.current;
    if (!node) return;
    setDownloading(true);
    try {
      const { toPng } = await import('html-to-image');
      const options = { pixelRatio: 2, backgroundColor: '#0A0A0A', cacheBust: true };
      let url: string;
      try {
        url = await toPng(node, options);
      } catch {
        url = await toPng(node, { ...options, skipFonts: true }); // fonts blocked: still give them the picture
      }
      const slug = (restaurantName || 'bill').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bill';
      const a = document.createElement('a');
      a.href = url;
      a.download = `snapsplit-${slug}-${isoDate(createdAt)}.png`;
      a.click();
    } catch {
      toast("Couldn't make the image. Try Copy summary instead.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-16">
      <ScreenHeader title="Here's the damage" step={readOnly ? undefined : 4} back={readOnly ? '/start' : '/assign'} />
      {readOnly && (
        <p className="-mt-3 mb-5 text-sub">
          {restaurantName || 'Untitled bill'} · <span className="num">{formatShortDateTime(createdAt)}</span>
        </p>
      )}

      {!readOnly && props.onRoundingMode && (
        <div role="radiogroup" aria-label="Rounding" className="mb-6 grid grid-cols-2 gap-1 rounded-btn bg-surface-2 p-1">
          {(
            [
              ['paise', 'Exact paise'],
              ['rupee', 'Round to ₹'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => props.onRoundingMode?.(value)}
              className={`min-h-[44px] rounded-chip text-sm font-medium transition-colors ${
                mode === value ? 'bg-accent text-on-accent' : 'text-sub hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-4">
        {result.shares.map((share, i) => {
          const person = byId.get(share.personId);
          return person ? <PersonReceipt key={share.personId} share={share} person={person} youId={youId} mode={mode} index={i} chargeTypes={chargeTypes} /> : null;
        })}
      </div>

      <div className="mt-6 flex items-baseline justify-between border-t border-line pt-4">
        <span className="font-semibold">Bill total</span>
        <span data-testid="bill-total">
          <MoneyText paise={sumOfTotals} mode={mode} className="text-2xl font-bold" />
        </span>
      </div>
      <p className="mt-1 flex items-center justify-end gap-1.5 text-sm text-success">
        <Check size={16} strokeWidth={2.5} aria-hidden /> Adds up exactly
      </p>
      {roundedAway && (
        <p className="mt-1 text-right text-sm text-sub">
          Rounded to the nearest rupee. The exact bill is <span className="num">{formatINR(exactTotal)}</span>.
        </p>
      )}

      <section aria-labelledby="who-paid" className="mt-10">
        <h2 id="who-paid" className="h2 text-[1.375rem]">
          Who paid?
        </h2>
        {readOnly ? (
          <p className="mt-2 text-sub">{payer ? `${personLabel(payer, youId)} paid.` : 'Nobody marked as the payer.'}</p>
        ) : (
          <div role="radiogroup" aria-label="Who paid" className="mt-3 flex flex-wrap gap-2">
            {people.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={payerId === p.id}
                onClick={() => props.onPayer?.(p.id)}
                className={`min-h-[44px] rounded-chip px-3 text-sm font-medium transition-colors ${
                  payerId === p.id ? 'bg-accent text-on-accent' : 'bg-surface-2 text-sub hover:text-ink'
                }`}
              >
                {personLabel(p, youId)}
              </button>
            ))}
          </div>
        )}

        {payer && !readOnly && (
          <div className="mt-5">
            <label htmlFor="upi" className="label mb-2 block">
              Payer's UPI ID
            </label>
            <input
              id="upi"
              value={payerUpi}
              onChange={(e) => props.onPayerUpi?.(e.target.value)}
              placeholder="name@bank"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={payerUpi !== '' && !upiOk}
              aria-describedby="upi-help"
              className="field num"
            />
            <p id="upi-help" className={`mt-2 text-sm ${payerUpi !== '' && !upiOk ? 'text-danger' : 'text-mute'}`}>
              {payerUpi !== '' && !upiOk ? "That doesn't look like a UPI ID (like name@okaxis)." : 'Saved on this device for next time.'}
            </p>
          </div>
        )}

        {payer && upiOk && (
          <ul className="mt-5 flex flex-col gap-3">
            {result.shares
              .filter((sh) => sh.personId !== payer.id && sh.total > 0)
              .map((sh) => {
                const debtor = byId.get(sh.personId);
                if (!debtor) return null;
                const link = upiLink({ upiId: payerUpi, payeeName: payer.name, amount: sh.total, restaurantName });
                return (
                  <li key={sh.personId} className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-4">
                    <p className="min-w-0 flex-1">
                      {personLabel(debtor, youId)} owes {personLabel(payer, youId)}{' '}
                      <MoneyText paise={sh.total} mode={mode} className="font-semibold" />
                    </p>
                    <a href={link} className={buttonClass('primary', 'md')}>
                      Pay via UPI
                    </a>
                    <UpiQr link={link} label={`UPI QR code for ${debtor.name} to pay ${payer.name}`} />
                  </li>
                );
              })}
          </ul>
        )}
      </section>

      <section aria-label="Share" className="mt-10 flex flex-col gap-3">
        <a href={whatsappUrl(text)} target="_blank" rel="noreferrer" className={buttonClass('primary', 'lg', 'w-full')}>
          <MessageCircle size={20} strokeWidth={2} aria-hidden />
          Share on WhatsApp
        </a>
        <div className="grid gap-3 min-[440px]:grid-cols-2">
          <Button variant="secondary" icon={<Copy size={18} strokeWidth={1.75} />} onClick={onCopy}>
            Copy summary
          </Button>
          <Button variant="secondary" icon={<Download size={18} strokeWidth={1.75} />} onClick={onDownload} disabled={downloading}>
            {downloading ? 'Making image…' : 'Download image'}
          </Button>
        </div>
        {props.onSave && (
          <Button variant="ghost" className="self-start px-1" icon={<RotateCcw size={16} />} onClick={props.onSave}>
            Save & start new
          </Button>
        )}
      </section>

      {/* Off-screen card that Download image turns into a PNG */}
      <div aria-hidden className="pointer-events-none fixed left-[-10000px] top-0">
        <ExportCard
          ref={exportRef}
          result={result}
          people={people}
          youId={youId}
          restaurantName={restaurantName}
          createdAt={createdAt}
        />
      </div>
    </main>
  );
}

export function PersonReceipt({
  share,
  person,
  youId,
  mode,
  index,
  chargeTypes,
}: {
  share: PersonShare;
  person: Person;
  youId: string | null;
  mode: RoundingMode;
  index: number;
  chargeTypes: Map<string, ChargeType>;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: reduce ? 0 : index * 0.03 }}
    >
      <ReceiptCard className="px-5 pt-4" data-testid="person-card">
        <div className="flex items-center gap-3">
          <Avatar name={person.name} color={person.color} size={40} />
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{personLabel(person, youId)}</h2>
          <span data-testid="person-total">
            <MoneyText paise={share.total} mode={mode} animateFrom="countUp" className="text-2xl font-bold text-accent" />
          </span>
        </div>
        <Dashed className="my-3" />
        {share.items.length === 0 ? (
          <p className="text-sm text-mute">Nothing assigned.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {share.items.map((it) => {
              const frac = fractionGlyph(it.fraction);
              return (
                <li key={it.itemId} className="flex items-baseline justify-between gap-4 text-[15px]">
                  <span className="min-w-0 text-ink">
                    {it.name || 'Item'}
                    {frac && <span className="num ml-1 text-sub">({frac})</span>}
                  </span>
                  <MoneyText paise={it.amount} mode={mode} />
                </li>
              );
            })}
          </ul>
        )}
        {share.charges.length > 0 && (
          <>
            <Dashed className="my-3" />
            <ul className="flex flex-col gap-1">
              {share.charges.map((c) => (
                <li key={c.chargeId} className="flex items-center justify-between gap-4 text-sm text-sub">
                  <span className={`tag tag-${chargeTypes.get(c.chargeId) ?? 'other'} min-w-0 text-xs`}>{c.label}</span>
                  <MoneyText paise={c.amount} mode={mode} className={c.amount < 0 ? 'text-success opacity-80' : ''} />
                </li>
              ))}
            </ul>
          </>
        )}
      </ReceiptCard>
    </motion.div>
  );
}

/** QR code of the UPI link, shown on desktop so a friend can scan it with their phone. */
function UpiQr({ link, label }: { link: string; label: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toString(link, { type: 'svg', margin: 1, color: { dark: '#0A0A0A', light: '#FAFAFA' } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [link]);
  if (!svg) return null;
  return (
    <div
      role="img"
      aria-label={label}
      className="hidden h-28 w-28 shrink-0 overflow-hidden rounded-chip lg:block [&>svg]:h-full [&>svg]:w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}


/** A clean summary card for the PNG: restaurant, date, everyone's total, the bill total and the wordmark. */
const ExportCard = forwardRef<
  HTMLDivElement,
  { result: SplitResult; people: Person[]; youId: string | null; restaurantName: string | null; createdAt: number }
>(function ExportCard({ result, people, youId, restaurantName, createdAt }, ref) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const total = result.shares.reduce((a, s) => a + s.total, 0);
  return (
    <div ref={ref} className="w-[420px] bg-bg p-6 font-sans text-ink">
      <ReceiptCard className="px-6 pt-6">
        <p className="text-xl font-bold">{restaurantName || 'Untitled bill'}</p>
        <p className="num text-sm text-mute">{formatShortDateTime(createdAt)}</p>
        <Dashed className="my-4" />
        <ul className="flex flex-col gap-2">
          {result.shares.map((s) => {
            const p = byId.get(s.personId);
            return p ? (
              <li key={s.personId} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2">
                  <Avatar name={p.name} color={p.color} size={28} />
                  {personLabel(p, youId)}
                </span>
                <span className="num font-semibold">{formatINR(s.total, result.roundingMode)}</span>
              </li>
            ) : null;
          })}
        </ul>
        <Dashed className="my-4" />
        <div className="flex items-baseline justify-between">
          <span className="font-semibold">Bill total</span>
          <span className="num text-2xl font-bold text-accent">{formatINR(total, result.roundingMode)}</span>
        </div>
        <div className="mt-6 flex justify-end">
          <Wordmark className="text-base" />
        </div>
      </ReceiptCard>
    </div>
  );
});
