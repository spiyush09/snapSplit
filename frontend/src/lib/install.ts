import { create } from 'zustand';

/** Chrome's install prompt event (not in the DOM typings). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'snapsplit.installDismissed';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** iOS Safari has no install event: the user adds the page from the Share sheet. */
function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

interface InstallState {
  event: BeforeInstallPromptEvent | null;
  installed: boolean;
  dismissed: boolean;
  ios: boolean;
  install: () => Promise<void>;
  dismiss: () => void;
}

export const useInstall = create<InstallState>()((set, get) => ({
  event: null,
  installed: isStandalone(),
  dismissed: readDismissed(),
  ios: isIosSafari(),
  install: async () => {
    const e = get().event;
    if (!e) return;
    await e.prompt();
    const { outcome } = await e.userChoice;
    set({ event: null, installed: outcome === 'accepted' });
  },
  dismiss: () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // storage unavailable: hide for this visit only
    }
    set({ dismissed: true });
  },
}));

/** What to offer: a one-tap install button, the iOS Share-sheet hint, or nothing. */
export function installOffer(s: Pick<InstallState, 'event' | 'installed' | 'ios'>): 'prompt' | 'ios' | null {
  if (s.installed) return null;
  if (s.event) return 'prompt';
  if (s.ios) return 'ios';
  return null;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useInstall.setState({ event: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ event: null, installed: true }));
}
