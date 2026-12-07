import { motion, useReducedMotion } from 'framer-motion';
import { PenLine, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Wordmark } from '../components/ScreenHeader';
import { ScanError, dataUrlToBlob, scanBill } from '../lib/api';
import type { ScannedBill } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

export const SCAN_STATUSES = ['Reading bill…', 'Finding items…', 'Checking the maths…', 'Almost there…'];
const STATUS_EVERY_MS = 1500;

// One request per photo, even when React mounts the screen twice (StrictMode) or it re-renders.
const inflight = new Map<string, Promise<ScannedBill>>();
function scanOnce(dataUrl: string): Promise<ScannedBill> {
  let p = inflight.get(dataUrl);
  if (!p) {
    p = dataUrlToBlob(dataUrl).then((blob) => scanBill(blob));
    inflight.set(dataUrl, p);
    p.catch(() => inflight.delete(dataUrl));
  }
  return p;
}

export function ScanningScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const imageDataUrl = useBillStore((s) => s.imageDataUrl);
  const applyScan = useBillStore((s) => s.applyScan);
  const startManual = useBillStore((s) => s.startManual);
  const reset = useBillStore((s) => s.reset);
  const [status, setStatus] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!imageDataUrl) return;
    let alive = true;
    const timer = setInterval(() => setStatus((s) => Math.min(s + 1, SCAN_STATUSES.length - 1)), STATUS_EVERY_MS);
    scanOnce(imageDataUrl)
      .then((bill) => {
        if (!alive) return;
        inflight.delete(imageDataUrl);
        applyScan(bill);
        navigate('/review', { replace: true });
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof ScanError ? e.message : 'Something went wrong reading the bill. Try again.');
      })
      .finally(() => clearInterval(timer));
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [imageDataUrl, applyScan, navigate]);

  if (!imageDataUrl) return <Navigate to="/start" replace />;

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-12 pt-5">
      <header className="flex h-12 items-center">
        <Wordmark />
      </header>

      <div className="relative mx-auto mt-6 w-fit overflow-hidden rounded-[12px] border border-line bg-surface">
        <img
          src={imageDataUrl}
          alt="The bill being scanned"
          className={`block max-h-[60vh] w-auto max-w-full object-contain ${error ? 'opacity-40' : ''}`}
        />
        {!error && !reduce && (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0"
            initial={{ top: '0%' }}
            animate={{ top: ['0%', '100%'] }}
            transition={{ duration: 1.6, ease: 'easeInOut', repeat: Infinity }}
          >
            {/* faint glow trail fading under the line */}
            <div className="-mt-12 h-12" style={{ background: 'linear-gradient(to bottom, transparent, rgba(255,214,10,0.18))' }} />
            <div className="h-[2px] bg-accent" />
          </motion.div>
        )}
      </div>

      <div className="mt-8" aria-live="polite">
        {error ? (
          <>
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
                icon={<PenLine size={18} strokeWidth={1.75} />}
                onClick={() => {
                  startManual();
                  navigate('/review', { replace: true });
                }}
              >
                Enter items manually
              </Button>
            </div>
          </>
        ) : (
          <p className="text-center text-lg font-medium">{SCAN_STATUSES[status]}</p>
        )}
      </div>
    </main>
  );
}
