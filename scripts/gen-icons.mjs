/**
 * توليد أيقونات PNG من icon.svg (خطة 10.4): 180 (آيفون)، 192، 512، maskable 512 (آمن 80%)، favicon 32، وأحادية اللون.
 * الألوان هنا نسخة من palette.ts (background = primary، accent = danger، mark = onPrimary).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('public/icons');
const primary = '#1F5FBF';
const danger = '#B02A2A';
const mark = '#FFFFFF';

const markLines = [
  [150, 132, 150, 380],
  [216, 132, 216, 380],
  [282, 132, 282, 380],
  [348, 132, 348, 380],
];

function svg({ background, markColor, accent, inset = 0 }) {
  const scale = (512 - inset * 2) / 512;
  const tx = inset;
  const lines = markLines
    .map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />`)
    .join('');
  const bg = background ? `<rect width="512" height="512" rx="96" fill="${background}" />` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  ${bg}
  <g transform="translate(${tx} ${tx}) scale(${scale})" stroke="${markColor}" stroke-width="34" stroke-linecap="round" fill="none">${lines}</g>
  <line transform="translate(${tx} ${tx}) scale(${scale})" x1="104" y1="372" x2="404" y2="140" stroke="${accent}" stroke-width="34" stroke-linecap="round" />
</svg>`;
}

async function write(name, source, size) {
  await sharp(Buffer.from(source)).resize(size, size).png().toFile(path.join(outDir, name));
}

await fs.mkdir(outDir, { recursive: true });

const normal = svg({ background: primary, markColor: mark, accent: danger });
const maskable = svg({ background: primary, markColor: mark, accent: danger, inset: 51 });
const mono = svg({ background: null, markColor: '#000000', accent: '#000000' });

await write('icon-180.png', normal, 180);
await write('icon-192.png', normal, 192);
await write('icon-512.png', normal, 512);
await write('icon-512-maskable.png', maskable, 512);
await write('favicon-32.png', normal, 32);
await write('icon-mono-512.png', mono, 512);
console.log('icons generated');
