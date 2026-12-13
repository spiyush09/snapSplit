import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Camera, ChevronRight, Clock3, ImageUp, PenLine, ReceiptText, Trash2, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import sampleBillUrl from '../assets/sample-bill.png';
import { Button, IconButton } from '../components/Button';
import { ScreenHeader } from '../components/ScreenHeader';
import { ReceiptCamera } from '../components/ReceiptCamera';
import { MoneyText } from '../components/MoneyText';
import { useToast } from '../components/Toast';
import { blobToDataUrl, prepareUpload } from '../lib/api';
import { formatShortDateTime } from '../lib/format';
import { installOffer, useInstall } from '../lib/install';
import { deleteHistoryEntry, loadHistory, restoreHistoryEntry } from '../lib/storage';
import type { HistoryEntry } from '../lib/types';
import { useBillStore } from '../store/useBillStore';

const isArtifact = import.meta.env.MODE === 'artifact';

/** Start a scan from a photo or from the bundled sample bill. Shared by Home and the landing page. */
export function useScanStarter() {
  const navigate = useNavigate();
  const startScan = useBillStore((s) => s.startScan);
  const toast = useToast((s) => s.show);
  const [busy, setBusy] = useState(false);

  const begin = async (image: Blob, sample = false) => {
    setBusy(true);
    try {
      const upload = await prepareUpload(image);
      startScan(await blobToDataUrl(upload));
      navigate('/scan', { state: { sample } });
    } catch {
      toast("Couldn't open that photo. Try another one.");
    } finally {
      setBusy(false);
    }
  };

  const onSample = async () => {
    try {
      if (isArtifact) {
        startScan(sampleBillUrl);
        navigate('/scan', { state: { sample: true } });
        return;
      }
      const blob = await (await fetch(sampleBillUrl)).blob();
      await begin(blob, true);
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
        <X size={16} />
      </IconButton>
    </div>
  );
}

export function HomeScreen() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const toast = useToast((s) => s.show);
  const { begin, onSample, busy } = useScanStarter();
  const startManual = useBillStore((s) => s.startManual);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [cameraOpen, setCameraOpen] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  function openCamera() {
    // Use the native camera on phones for full-resolution photos and autofocus.
    if (navigator.maxTouchPoints > 0 || !navigator.mediaDevices?.getUserMedia) {
      cameraRef.current?.click();
    } else {
      setCameraOpen(true);
    }
  }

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
    <main className="app-workspace">
      <ScreenHeader title="Start a split" subtitle={isArtifact
        ? 'Take a photo or upload a receipt. Photos are read on this device.'
        : 'Scan a receipt, upload a photo or enter the items yourself.'} />

      <div className="workspace-grid start-grid">
        <div className="min-w-0">
          <section className="app-panel" aria-labelledby="new-bill-heading">
            <h2 id="new-bill-heading" className="panel-title">Add a bill</h2>
            <div className="bill-options mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">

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
              <Button size="lg" block disabled={busy} icon={<Camera size={20} />} onClick={openCamera}>
                <span>Take a photo<small aria-hidden>Use your camera</small></span>
              </Button>
              <Button
                size="lg"
                variant="secondary"
                block
                disabled={busy}
                className="gallery"
                icon={<ImageUp size={20} />}
                onClick={() => galleryRef.current?.click()}
              >
                <span>Upload image<small aria-hidden>Choose a saved photo</small></span>
              </Button>

              <Button
                size="lg"
                variant="secondary"
                disabled={busy}
                className="manual"
                icon={<PenLine size={18} />}
                onClick={() => {
                  startManual();
                  navigate('/review');
                }}
              >
                <span>Enter items manually<small aria-hidden>Type in dishes and prices</small></span>
              </Button>
              <Button size="lg" variant="secondary" className="sample" icon={<ReceiptText size={19} />} disabled={busy} onClick={onSample}>
                <span>Try a sample bill<small aria-hidden>Explore a café receipt</small></span>
              </Button>
            </div>
          </section>
          {cameraOpen && <ReceiptCamera onClose={() => setCameraOpen(false)}
            onPhoto={begin} onUpload={() => galleryRef.current?.click()} />}
          {!isArtifact && <InstallRow />}
        </div>

        <section aria-labelledby="recent-heading" className="app-panel history-panel">
          <h2 id="recent-heading" className="panel-title flex items-center gap-2">
            <Clock3 size={19} className="text-sub" aria-hidden /> Recent splits
          </h2>
          {history.length === 0 ? (
            <div className="empty-history">
              <ReceiptText aria-hidden />
              <p className="font-semibold text-ink">No splits yet</p>
              <p>Saved splits will appear here on this device.</p>
            </div>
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
                    className="flex items-center border-b border-line"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/summary?history=${encodeURIComponent(h.id)}`)}
                      className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 py-2 text-left"
                    >
                      <ReceiptText size={19} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{h.restaurantName || 'Untitled bill'}</span>
                        <span className="num block text-xs text-mute">
                          {formatShortDateTime(h.createdAt)}, {h.people.length} people
                        </span>
                      </span>
                      <MoneyText paise={h.result.billTotal} mode={h.roundingMode} className="font-medium" />
                      <ChevronRight size={16} className="text-mute" aria-hidden />
                    </button>
                    <IconButton label={`Delete ${h.restaurantName || 'untitled bill'} split`} tone="danger" onClick={() => onDelete(h)}>
                      <Trash2 size={16} />
                    </IconButton>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
