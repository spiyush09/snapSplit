import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'vite';

const { output } = await build({
  mode: 'artifact',
  build: {
    write: false,
    assetsInlineLimit: () => true,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const html = output.find((file) => file.fileName === 'index.html').source;
const script = output.find((file) => file.type === 'chunk' && file.isEntry);
const styles = output.find((file) => file.fileName.endsWith('.css'));
const logo = await readFile('public/icons/icon-192.png');
const ocrNotices = await Promise.all([
  'tesseract.js/LICENSE.md',
  'tesseract.js-core/LICENSE',
  'tesseract.js/dist/worker.min.js.LICENSE.txt',
].map(file => readFile(resolve('node_modules', file), 'utf8')));
const artifact = html
  .replace('</body>', () => `<!-- Tesseract.js and Tesseract.js Core\n${ocrNotices.join('\n')} -->\n</body>`)
  .replace(/<link[^>]+href="(?:https:\/\/fonts\.[^"]+|\/icons\/apple-touch-icon-180\.png)"[^>]*>\s*/g, '')
  .replace(/(<link rel="icon"[^>]+href=")[^"]+/, `$1data:image/png;base64,${logo.toString('base64')}`)
  .replace(/<script[^>]+src="[^"]+"[^>]*><\/script>/, () =>
    `<script type="module">${script.code.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(/<link[^>]+href="[^"]+\.css"[^>]*>/, () => `<style>${styles.source}</style>`);

const destination = resolve(process.argv[2] ?? '../SnapSplit.html');
await writeFile(destination, artifact);
console.log(`Shareable demo written to ${destination}`);
