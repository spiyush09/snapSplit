import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Camera, ChevronRight, ImageUp, Trash2, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import sampleBillUrl from '../assets/sample-bill.png';
import { Button, IconButton } from '../components/Button';
import { MoneyText } from '../components/MoneyText';
import { Wordmark } from '../components/ScreenHeader';
import { useToast } from '../components/Toast';
import { blobToDataUrl, prepareUpload } from '../lib/api';
import { formatShortDateTime } from '../lib/format';
import { installOffer, useInstall } from '../lib/install';
import { deleteHistoryEntry, loadHistory, restoreHistoryEntry } from '../lib/storage';
import type { HistoryEntry } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

/** Start a scan from a photo or from the bundled sample bill. Shared by Home and the landing page. */
export function useScanStarter() {
  const navigate = useNavigate();
  const startScan = useBillStore((s) => s.startScan);
  const toast = useToast((s) => s.show);
  const [busy, setBusy] = useState(false);

  const begin = async (image: Blob) => {
    setBusy(true);
    try {
      const upload = await prepareUpload(image);
      startScan(await blobToDataUrl(upload));
      navigate('/scan');
    } catch {
      toast("Couldn't open that photo. Try another one.");
    } finally {
      setBusy(false);
    }
  };

  const onSample = async () => {
    try {
      const blob = await (await fetch(sampleBillUrl)).blob();
      await begin(new File([blob], 'sample-bill.png', { type: 'image/png' }));
    } catch {
      toast("Couldn't load the sample bill.");
    }
  };

  return { begin, onSample, busy };
}

/** One dismissible line offering to install the app; hidden once installed, dismissed or not installable. */
function InstallRow() {
  const { event, installed, ios, dismissed, install, dismiss } = useInstall();
  const offer = installOffer({ event, installed, ios });
  if (!offer || dismissed) return null;
  return (
    <div className="mt-8 flex items-center gap-2 rounded-card border border-line bg-surface py-1 pl-4 pr-1">
      <p className="min-w-0 flex-1 py-2 text-sm text-sub">
        {offer === 'ios' ? (
          <>Add SnapSplit to your home screen: tap Share, then "Add to Home Screen".</>
        ) : (
          <>Add SnapSplit to your home screen</>
        )}
      </p>
      {offer === 'prompt' && (
        <Button variant="secondary" className="min-h-[44px] shrink-0 px-3 text-sm" onClick={() => void install()}>
          Install
        </Button>
      )}
      <IconButton label="Dismiss install suggestion" onClick={dismiss}>
        <X size={16} strokeWidth={2} />
      </IconButton>
    </div>
  );
}

export function HomeScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const toast = useToast((s) => s.show);
  const { begin, onSample, busy } = useScanStarter();
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void begin(file);
  };

  const onDelete = (entry: HistoryEntry) => {
    const index = history.findIndex((h) => h.id === entry.id);
    deleteHistoryEntry(entry.id);
    setHistory(loadHistory());
    toast('Split deleted.', {
      label: 'Undo',
      onClick: () => {
        restoreHistoryEntry(entry, index);
        setHistory(loadHistory());
      },
    });
  };

  return (
    <main className="mx-auto w-full max-w-app px-5 pb-16 pt-5">
      <header className="flex h-12 items-center">
        <Wordmark />
      </header>

      <section className="pt-10">
        <h1 className="h1">
          Split the bill.
          <br />
          <span className="text-accent">Not the friendship.</span>
        </h1>
        <p className="mt-5 text-base text-sub">
          Snap a restaurant bill. Tap who had what. Everyone pays exactly their share — GST included.
        </p>

        <div className="mt-8 flex flex-col gap-3">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={onFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
          />
          <input ref={galleryRef} type="file" accept="image/*" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden />
          <Button size="lg" block disabled={busy} icon={<Camera size={20} strokeWidth={2} />} onClick={() => cameraRef.current?.click()}>
            Scan a bill
          </Button>
          <Button
            size="lg"
            variant="secondary"
            block
            disabled={busy}
            icon={<ImageUp size={20} strokeWidth={1.75} />}
            onClick={() => galleryRef.current?.click()}
          >
            Upload from gallery
          </Button>
          <Button variant="ghost" className="-ml-1 self-start px-1" disabled={busy} onClick={onSample} iconRight={<ArrowRight size={16} />}>
            No bill handy? Try a sample
          </Button>
        </div>
      </section>

      <InstallRow />

      <section aria-labelledby="recent-heading" className="mt-14">
        <h2 id="recent-heading" className="label">
          Recent splits
        </h2>
        {history.length === 0 ? (
          <p className="mt-4 border-t border-dashed border-line pt-4 text-sub">No splits yet. Your wallet thanks you.</p>
        ) : (
          <ul className="mt-3 border-t border-dashed border-line">
            <AnimatePresence initial={false}>
              {history.map((h, i) => (
                <motion.li
                  key={h.id}
                  layout={!reduce}
                  initial={reduce ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.18, delay: reduce ? 0 : Math.min(i, 10) * 0.03 }}
                  className="flex items-center border-b border-dashed border-line"
                >
                  <button
                    type="button"
                    onClick={() => navigate(`/summary?history=${encodeURIComponent(h.id)}`)}
                    className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{h.restaurantName || 'Untitled bill'}</span>
                      <span className="num block text-xs text-mute">
                        {formatShortDateTime(h.createdAt)} · {h.people.length} people
                      </span>
                    </span>
                    <MoneyText paise={h.result.billTotal} mode={h.roundingMode} className="font-medium" />
                    <ChevronRight size={16} className="text-mute" aria-hidden />
                  </button>
                  <IconButton label={`Delete ${h.restaurantName || 'untitled bill'} split`} tone="danger" onClick={() => onDelete(h)}>
                    <Trash2 size={16} strokeWidth={1.75} />
                  </IconButton>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </main>
  );
}
