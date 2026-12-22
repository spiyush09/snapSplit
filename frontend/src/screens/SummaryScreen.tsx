import { motion, useReducedMotion } from 'framer-motion';
import { Check, Copy, Download, MessageCircle, RotateCcw, UsersRound } from 'lucide-react';
import QRCode from 'qrcode';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import mascot from '../assets/receipt-mascot.svg';
import './export-card.css';
import { Avatar } from '../components/Avatar';
import { SelectionHighlight } from '../components/SelectionHighlight';
import { Button, buttonClass } from '../components/Button';
import { MoneyText } from '../components/MoneyText';
import { Dashed, ReceiptCard } from '../components/ReceiptCard';
import { BillHeading, ScreenHeader, Wordmark } from '../components/ScreenHeader';
import { useToast } from '../components/Toast';
import { formatINR, formatShortDateTime, fractionGlyph, isoDate, personLabel } from '../lib/format';
import { copyText, isValidUpiId, summaryText, upiLink, whatsappUrl } from '../lib/share';
import { computeSplit, unassignedItems } from '../lib/split';
import { getHistoryEntry, loadUpiId, saveHistoryEntry, saveUpiId } from '../lib/storage';
import type { Charge, HistoryEntry, Person, PersonShare, RoundingMode, SplitResult } from '../lib/types';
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
      const options = { pixelRatio: 2, backgroundColor: getComputedStyle(node).backgroundColor, cacheBust: true };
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
    <main className="app-workspace">
      <ScreenHeader title="Here's the damage" step={readOnly ? undefined : 4} back={readOnly ? '/start' : '/assign'}
        subtitle={readOnly ? formatShortDateTime(createdAt) : 'Review each share and send the split to your group.'} />

      <div className="workspace-grid summary-grid">
        <div className="min-w-0">
          <div className="summary-mobile-total">
            <span className="truncate">{restaurantName || 'Bill total'}</span>
            <MoneyText paise={sumOfTotals} mode={mode} />
          </div>
          {!readOnly && props.onRoundingMode && (
            <div role="radiogroup" aria-label="Rounding" className="rounding-options mb-6 grid grid-cols-2 gap-1 rounded-btn bg-surface-2 p-1">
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
                  className="selection-button min-h-[44px] rounded-btn text-sm font-medium text-ink"
                >
                  {mode === value && <SelectionHighlight group="rounding" />}
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {result.shares.map((share, i) => {
              const person = byId.get(share.personId);
              return person ? <PersonReceipt key={share.personId} share={share} person={person} youId={youId} mode={mode} index={i} /> : null;
            })}
          </div>

          <p className="mt-6 flex items-center justify-end gap-1.5 text-sm font-semibold text-success">
            <Check size={16} aria-hidden /> Adds up exactly
          </p>
          {roundedAway && (
            <p className="mt-1 text-right text-sm text-sub">
              Rounded to the nearest rupee. The exact bill is <span className="num">{formatINR(exactTotal)}</span>.
            </p>
          )}
        </div>
        <div className="grid min-w-0 gap-4">
          <section aria-labelledby="who-paid" className="bill-panel">
            <BillHeading name={restaurantName} amount={sumOfTotals} mode={mode}>
              Bill total · {people.length} people
            </BillHeading>
            <div className="panel-body">
              <h2 id="who-paid" className="h2 text-[1.375rem]">
                Who paid?
              </h2>
              {readOnly ? (
                <p className="mt-2 text-sub">{payer ? `${personLabel(payer, youId)} paid.` : 'Nobody marked as the payer.'}</p>
              ) : (
                <div role="radiogroup" aria-label="Who paid" className="mt-3 flex flex-wrap gap-2">
                  {people.map((p, index) => (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={payerId === p.id}
                      onClick={() => props.onPayer?.(p.id)}
                      className="assign-chip selection-button"
                    >
                      {payerId === p.id && <SelectionHighlight group="payer" />}
                      <Avatar name={p.name} index={index} selected={payerId === p.id} />
                      <span className="truncate">{personLabel(p, youId)}</span>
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
                          <a href={link} className={buttonClass('secondary', 'md')}>
                            Pay via UPI
                          </a>
                          <UpiQr link={link} label={`UPI QR code for ${debtor.name} to pay ${payer.name}`} />
                        </li>
                      );
                    })}
                </ul>
              )}
            </div>
          </section>

          <section aria-label="Share" className="app-panel share-panel flex flex-col gap-3">
            <h2 className="panel-title">Share the split</h2>
            <a href={whatsappUrl(text)} target="_blank" rel="noreferrer" className={buttonClass('primary', 'lg', 'w-full')}>
              <MessageCircle size={20} aria-hidden />
              Share on WhatsApp
            </a>
            <div className="grid gap-3 min-[480px]:max-lg:grid-cols-2 xl:grid-cols-2">
              <Button variant="secondary" icon={<Copy size={18} />} onClick={onCopy}>
                Copy summary
              </Button>
              <Button variant="secondary" icon={<Download size={18} />} onClick={onDownload} disabled={downloading}>
                {downloading ? 'Making image…' : 'Download image'}
              </Button>
            </div>
            {props.onSave && (
              <Button variant="ghost" className="self-start px-1" icon={<RotateCcw size={16} />} onClick={props.onSave}>
                Save & start new
              </Button>
            )}
          </section>
        </div>
      </div>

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
}: {
  share: PersonShare;
  person: Person;
  youId: string | null;
  mode: RoundingMode;
  index: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, delay: reduce ? 0 : index * 0.03 }}
    >
      <ReceiptCard className="person-receipt flex h-full flex-col px-5 pt-4" data-testid="person-card">
        <div className="flex items-center gap-3">
          <Avatar name={person.name} index={index} />
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{personLabel(person, youId)}</h2>
          <span data-testid="person-total">
            <MoneyText paise={share.total} mode={mode} animateFrom="countUp" className="text-2xl font-bold text-ink" />
          </span>
        </div>
        <Dashed className="my-3" />
        {share.items.length === 0 ? (
          <p className="grow text-sm text-mute">Nothing assigned.</p>
        ) : (
          <ul className="flex grow flex-col gap-1">
            {share.items.map((it) => {
              const frac = fractionGlyph(it.fraction);
              return (
                <li key={it.itemId} className="receipt-line text-[15px]">
                  <span className="min-w-0 text-ink">
                    {it.name || 'Item'}
                    {frac && <span className="num ml-1 text-sub">({frac})</span>}
                  </span>
                  <span className="receipt-leader" aria-hidden />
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
                <li key={c.chargeId} className="receipt-line text-sm text-sub">
                  <span className="min-w-0 text-xs text-sub">{c.label}</span>
                  <span className="receipt-leader" aria-hidden />
                  <MoneyText paise={c.amount} mode={mode} />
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
    QRCode.toString(link, { type: 'svg', margin: 1, color: { dark: '#0B0B0B', light: '#F5F5F0' } })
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
    <div ref={ref} className="export-card">
      <div className="export-ticket">
        <header>
          <img src={mascot} alt="" width="161" height="161" />
          <h2>{restaurantName || 'Untitled bill'}</h2>
          <time>{formatShortDateTime(createdAt, true)}</time>
          <div className="export-label">Bill total</div>
          <strong>{formatINR(total, result.roundingMode)}</strong>
        </header>
        <section>
          <div className="export-heading">
            <span className="export-label">The split</span>
            <span className="flex items-center gap-1.5"><UsersRound size={18} />{people.length} people</span>
          </div>
          <ul>
            {result.shares.map((share, index) => {
              const person = byId.get(share.personId);
              if (!person) return null;
              return (
                <li key={share.personId}>
                  <Avatar name={person.name} index={index} />
                  <div>
                    {personLabel(person, youId)}
                    {total > 0 && <small>{(share.total * 100 / total).toFixed(1)}% of bill</small>}
                  </div>
                  <b>{formatINR(share.total, result.roundingMode)}</b>
                </li>
              );
            })}
          </ul>
          <footer><Wordmark markHeight={31} className="text-[21px]" /></footer>
        </section>
      </div>
    </div>
  );
});
