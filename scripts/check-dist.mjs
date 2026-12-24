/**
 * فحص مخرجات البناء: معارض التطوير (`/ui` و`/customers-preview`) و`visual.html`
 * ما تدخلش `dist`. بيتشغّل بعد `npm run build` في CI.
 *
 * العلامات دي نصوص من بيانات المعارض الثابتة (مش من حزمة النصوص المشتركة اللي
 * بتتبني في كل الأحوال)، فظهورها في dist معناه إن موديول المعرض اتبنى فعلًا.
 */
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
const MARKERS = ['customers-preview', 'عم صابر', 'لحمة بقري'];

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

if (!fs.existsSync(dist)) {
  console.log('مفيش dist — الفحص بيتخطى');
  process.exit(0);
}

const files = walk(dist);
const bad = [];
for (const file of files) {
  if (!/\.(js|css|html|json|webmanifest)$/.test(file)) continue;
  const text = fs.readFileSync(file, 'utf8');
  for (const marker of MARKERS) {
    if (text.includes(marker)) bad.push(`${path.relative(dist, file)}: ${marker}`);
  }
}

if (bad.length > 0) {
  console.error('معارض التطوير دخلت البناء:');
  for (const line of bad) console.error(`  ${line}`);
  process.exit(1);
}

console.log(`dist نضيف: ${files.length} ملف من غير معارض التطوير`);
