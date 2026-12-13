import { createWorker, OEM, PSM } from 'tesseract.js';
import workerScript from 'tesseract.js/dist/worker.min.js?raw';
import coreScript from 'tesseract.js-core/tesseract-core-lstm.wasm.js?raw';
import english from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url';
import { ScanError } from './api';
import { parseReceipt } from './parseReceipt';

// Package the engine and dictionary with the HTML so file:// scans need no network.
export async function localScan(dataUrl: string) {
  const start = performance.now();
  const photo = new Image();
  photo.src = dataUrl;
  try {
    await photo.decode();
  } catch {
    throw new ScanError('This browser could not open the photo. Try a JPG or PNG.', 400);
  }
  const scale = Math.min(2, 2000 / Math.max(photo.width, photo.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.filter = 'grayscale(1) contrast(1.25)';
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);

  // The worker appends /eng.traineddata.gz. Put that suffix in the fragment of the inline data URL.
  const workerPath = URL.createObjectURL(new Blob([coreScript, '\n', workerScript], { type: 'text/javascript' }));
  try {
    const worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath, langPath: english + '#', workerBlobURL: false, cacheMethod: 'none',
    });
    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '300' });
      const { data: result } = await worker.recognize(canvas, { rotateAuto: true }, { blocks: true });
      const lines = result.blocks?.flatMap(b => b.paragraphs.flatMap(p => p.lines)) ?? [];
      return parseReceipt(lines, Math.round(performance.now() - start));
    } finally {
      await worker.terminate();
    }
  } finally {
    URL.revokeObjectURL(workerPath);
  }
}
