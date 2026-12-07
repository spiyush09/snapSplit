import type { ChargeType, ScannedBill } from './types';

interface ScanResponse {
  restaurant_name: string | null;
  items: { id: string; name: string; qty: number; unit_price: number | null; price: number; confidence: number }[];
  charges: { id: string; label: string; type: ChargeType; amount: number }[];
  subtotal: number | null;
  grand_total: number | null;
  warnings: string[];
  processing_ms: number;
}

/** A failed scan, carrying the backend's friendly `detail` message. */
export class ScanError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ScanError';
  }
}

const FALLBACK = 'Something went wrong reading the bill. Try again.';

/** POST the image to /api/scan and map the snake_case response to camelCase. */
export async function scanBill(image: Blob, signal?: AbortSignal): Promise<ScannedBill> {
  const form = new FormData();
  form.append('file', image, image instanceof File ? image.name : 'bill.jpg');
  let res: Response;
  try {
    res = await fetch('/api/scan', { method: 'POST', body: form, signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ScanError("You're offline. Scanning needs an internet connection.", 0);
    }
    throw new ScanError("Couldn't reach the server. Check your connection and try again.", 0);
  }
  if (!res.ok) {
    let detail = FALLBACK;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // not JSON: keep the generic message
    }
    throw new ScanError(detail, res.status);
  }
  return fromResponse((await res.json()) as ScanResponse);
}

export function fromResponse(d: ScanResponse): ScannedBill {
  return {
    restaurantName: d.restaurant_name,
    items: d.items.map((i) => ({
      id: i.id,
      name: i.name,
      qty: i.qty,
      unitPrice: i.unit_price,
      price: i.price,
      confidence: i.confidence,
    })),
    charges: d.charges.map((c) => ({ id: c.id, label: c.label, type: c.type, amount: c.amount })),
    subtotal: d.subtotal,
    grandTotal: d.grand_total,
    warnings: d.warnings,
    processingMs: d.processing_ms,
  };
}

/** Downscale anything over 2000px on its longest side to a 2000px JPEG (quality 0.85) before upload. */
export async function prepareUpload(file: Blob, maxSide = 2000): Promise<Blob> {
  if (typeof createImageBitmap !== 'function') return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // e.g. HEIC in browsers that can't decode it: let the server handle it
  }
  const longest = Math.max(bitmap.width, bitmap.height);
  if (longest <= maxSide) {
    bitmap.close();
    return file;
  }
  const scale = maxSide / longest;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return blob ?? file;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const [head = '', body = ''] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'image/jpeg';
  const bytes = atob(body);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}
