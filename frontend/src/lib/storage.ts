/** localStorage: split history, recent names and the payer's UPI ID. Never throws. */
import type { HistoryEntry } from './types';

const HISTORY_KEY = 'snapsplit.history';
const NAMES_KEY = 'snapsplit.recentNames';
const UPI_KEY = 'snapsplit.upiId';
export const MAX_HISTORY = 30;
const MAX_NAMES = 12;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full, disabled or in private mode: history is a convenience, so carry on.
  }
}

export function loadHistory(): HistoryEntry[] {
  const list = read<unknown>(HISTORY_KEY, []);
  return Array.isArray(list) ? (list as HistoryEntry[]) : [];
}

export function getHistoryEntry(id: string): HistoryEntry | undefined {
  return loadHistory().find((h) => h.id === id);
}

/** Save (newest first), keeping the latest 30. */
export function saveHistoryEntry(entry: HistoryEntry): void {
  write(HISTORY_KEY, [entry, ...loadHistory().filter((h) => h.id !== entry.id)].slice(0, MAX_HISTORY));
}

export function deleteHistoryEntry(id: string): void {
  write(
    HISTORY_KEY,
    loadHistory().filter((h) => h.id !== id),
  );
}

/** Put a deleted entry back where it was (undo). */
export function restoreHistoryEntry(entry: HistoryEntry, index: number): void {
  const list = loadHistory().filter((h) => h.id !== entry.id);
  list.splice(Math.min(index, list.length), 0, entry);
  write(HISTORY_KEY, list.slice(0, MAX_HISTORY));
}

export function loadRecentNames(): string[] {
  const list = read<unknown>(NAMES_KEY, []);
  return Array.isArray(list) ? list.filter((n): n is string => typeof n === 'string') : [];
}

export function rememberNames(names: string[]): void {
  const seen = new Set<string>();
  const merged = [...names, ...loadRecentNames()].filter((n) => {
    const key = n.trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  write(NAMES_KEY, merged.slice(0, MAX_NAMES));
}

export function loadUpiId(): string {
  const v = read<unknown>(UPI_KEY, '');
  return typeof v === 'string' ? v : '';
}

export function saveUpiId(upiId: string): void {
  write(UPI_KEY, upiId.trim());
}
