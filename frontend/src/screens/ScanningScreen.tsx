import { useIsPresent, useReducedMotion } from 'framer-motion';
import { Check, PenLine, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { ScanError, dataUrlToBlob, fromResponse, scanBill } from '../lib/api';
import type { ScannedBill } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

export const SCAN_STATUSES = ['Reading bill…', 'Finding items…', 'Checking the maths…', 'Almost there…'];
const STATUS_EVERY_MS = 1500;

// One request per photo, even when React mounts the screen twice (StrictMode) or it re-renders.
const inflight = new Map<string, Promise<ScannedBill>>();
function scanOnce(dataUrl: string): Promise<ScannedBill> {
  let p = inflight.get(dataUrl);
  if (!p) {
    const scan = import.meta.env.MODE === 'artifact'
      ? import('../lib/localScan').then(({ localScan }) => localScan(dataUrl))
      : dataUrlToBlob(dataUrl).then(blob => scanBill(blob));
    p = scan.finally(() => inflight.delete(dataUrl));
    inflight.set(dataUrl, p);
  }
  return p;
}

// The standalone file has no OCR server. Its sample uses the bundled result.
async function bundledSample(): Promise<ScannedBill> {
  const { default: sample } = await import('../../../backend/samples/bill_cafe.expected.json');
  return fromResponse({
    ...sample,
    items: sample.items.map((item, index) => ({ ...item, id: `item-${index}`, confidence: 1 })),
    charges: sample.charges.map((charge, index) => ({ ...charge, id: `charge-${index}`, type: 'tax' })),
    warnings: [],
    processing_ms: 0,
  });
}

// Dish name centers and widths as percentages of sample-bill.png.
const SAMPLE_ROWS = [
  { top: 48.2, width: 22 },
  { top: 54.2, width: 33 },
  { top: 57.2, width: 24 },
  { top: 60.2, width: 24 },
  { top: 63.2, width: 43 },
] as const;

function SampleScan({ image, count }: { image: string; count: number | null }) {
  return (
    <main className="sample-scan">
      <div className="sample-scanner" aria-hidden>
        <img src={image} alt="" />
        {SAMPLE_ROWS.map(({ top, width }) => (
          <span className="sample-detection" key={top}
            style={{ top: `${top}%`, width: `${width}%`, animationDelay: `${660 + (top - SAMPLE_ROWS[0].top) * 33}ms` }} />
        ))}
        <span className="sample-sweep" />
      </div>
      <h1 aria-live="polite">
        {count === null ? 'Reading sample bill…' : (
          <><Check aria-hidden size={22} /> {count} {count === 1 ? 'item' : 'items'} detected</>
        )}
      </h1>
    </main>
  );
}

export function ScanningScreen() {
  const navigate = useNavigate();
  const sample = useLocation().state?.sample === true;
  const reduce = useReducedMotion();
  const present = useIsPresent();
  const [count, setCount] = useState<number | null>(null);
  const imageDataUrl = useBillStore((s) => s.imageDataUrl);
  const applyScan = useBillStore((s) => s.applyScan);
  const startManual = useBillStore((s) => s.startManual);
  const reset = useBillStore((s) => s.reset);
  const [status, setStatus] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageDataUrl || !present) return;
    let alive = true;
    const timer = sample ? undefined : setInterval(() => setStatus((s) => Math.min(s + 1, SCAN_STATUSES.length - 1)), STATUS_EVERY_MS);
    const result = sample && import.meta.env.MODE === 'artifact' ? bundledSample() : scanOnce(imageDataUrl);
    // Run the scan and its visual reveal together. A slow response never adds another full animation.
    let revealTimer: number | undefined;
    let reviewTimer: number | undefined;
    const reveal = sample && !reduce
      ? new Promise<void>(resolve => { revealTimer = window.setTimeout(resolve, 1650); })
      : Promise.resolve();
    Promise.all([result, reveal])
      .then(([bill]) => {
        if (!alive) return;
        const openReview = () => {
          applyScan(bill);
          navigate('/review', { replace: true });
        };
        if (sample) {
          setCount(bill.items.length);
          reviewTimer = window.setTimeout(openReview, reduce ? 300 : 550);
        } else {
          openReview();
        }
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof ScanError ? e.message : 'Something went wrong reading the bill. Try again.');
      })
      .finally(() => clearInterval(timer));
    return () => {
      alive = false;
      clearTimeout(revealTimer);
      clearTimeout(reviewTimer);
      clearInterval(timer);
    };
  }, [imageDataUrl, applyScan, navigate, sample, reduce, present]);

  if (!imageDataUrl) return <Navigate to="/start" replace />;
  if (sample && !error) return <SampleScan image={imageDataUrl} count={count} />;

  if (!error) {
    return (
      <main className="sample-scan">
        <div className="photo-scanner">
          <img src={imageDataUrl} alt="The bill being scanned" />
          <span className="sample-sweep" aria-hidden />
        </div>
        <h1 aria-live="polite">{SCAN_STATUSES[status]}</h1>
        <Button variant="secondary" onClick={() => navigate('/start', { replace: true })}>Cancel</Button>
      </main>
    );
  }

  return (
    <main className="app-workspace">
      <ScreenHeader title="Check the photo" back="/start" subtitle="Try a well-lit photo with all four corners in view." />
      <div className="workspace-grid">
        <div className="app-panel">
          <img src={imageDataUrl} alt="Uploaded receipt" className="mx-auto max-h-[50vh] rounded-chip object-contain" />
        </div>
        <div className="app-panel">
          <Banner tone="error">{error}</Banner>
          <div className="mt-6 flex flex-col gap-3">
            <Button
              size="lg"
              block
              icon={<RotateCcw size={18} />}
              onClick={() => {
                reset();
                navigate('/start', { replace: true });
              }}
            >
              Try another photo
            </Button>
            <Button
              size="lg"
              variant="secondary"
              block
              icon={<PenLine size={18} />}
              onClick={() => {
                startManual(imageDataUrl);
                navigate('/review', { replace: true });
              }}
            >
              Enter items manually
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
