// Regenerate the PWA icons from the site logo: node scripts/make-icons.mjs
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const logo = join(root, 'src/assets/logo.png');

const outputs = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'apple-touch-icon-180.png', size: 180, scale: 0.9, background: '#0B0B0B' },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.65, background: '#0B0B0B' },
];

for (const { file, size, scale, background = '#0B0B0B' } of outputs) {
  const logoSize = Math.round(size * scale);
  const mark = await sharp(logo).resize(logoSize, logoSize, { fit: 'contain', background: '#00000000' }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: mark, gravity: 'centre' }])
    .png()
    .toFile(join(root, 'public/icons', file));
  console.log(`public/icons/${file}`);
}
