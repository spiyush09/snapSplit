// Regenerate the PWA icons from the mark in public/favicon.svg:  node scripts/make-icons.mjs
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const favicon = await readFile(join(root, 'public/favicon.svg'), 'utf8');

// The mark is everything after the favicon's rounded background rect.
const mark = favicon.replace(/^[\s\S]*?<rect[^>]*rx="6"[^>]*\/>/, '').replace(/<\/svg>\s*$/, '');
const BG = '#0A0A0A';

/** A full-bleed square icon: the mark centred and scaled by `scale` (1 = the favicon's proportions). */
function iconSvg(scale) {
  const t = 16 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="${BG}"/><g transform="translate(${t} ${t}) scale(${scale})">${mark}</g></svg>`;
}

const outputs = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'apple-touch-icon-180.png', size: 180, scale: 0.9 },
  // Maskable: the mark's corners must sit inside the central 80% circle, so shrink it.
  { file: 'icon-maskable-512.png', size: 512, scale: 0.75 },
];

for (const { file, size, scale } of outputs) {
  await sharp(Buffer.from(iconSvg(scale)), { density: 72 * (size / 32) })
    .resize(size, size)
    .png()
    .toFile(join(root, 'public/icons', file));
  console.log(`public/icons/${file}`);
}
