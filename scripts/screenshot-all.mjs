/**
 * لقطات الشاشات (خطة المرحلة ٧، بند ٧): كل شاشة مربوطة في المعرض، ٣٩٠ و١٢٨٠،
 * في الثيمين، وفيها بيانات عربية وإنجليزية صعبة (أسماء طويلة وأرقام كبيرة من
 * بيانات المعرض نفسها).
 *
 *   npx vite --port 5178 --strictPort &
 *   node scripts/screenshot-all.mjs /tmp/shots
 *
 * بيطبع في الآخر التغطية والناقص، عشان مجلد اللقطات ما يبقاش شهادة على شاشات
 * مش موجودة فيه.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import { HARNESS_SCREENS, SCREENS, coverage } from './screens.mjs';

const OUT = process.argv[2] ?? '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const EXE = process.env['CHROME_PATH'] ?? '/usr/bin/google-chrome';

const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });
const SIZES = [
  { tag: '390', width: 390, height: 844 },
  { tag: '1280', width: 1280, height: 800 },
];

// لقطة صفحة فاضية بتطلع صغيرة جدًا: بنفشل عليها عشان مجلد اللقطات ما يبقاش
// فيه صور بيضا من غير ما حد ياخد باله.
const MIN_BYTES = 3000;
let shots = 0;
let blanks = 0;
for (const size of SIZES) {
  for (const theme of ['light', 'dark']) {
    for (const screen of HARNESS_SCREENS) {
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        locale: 'ar-EG',
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      await page.goto(
        `${BASE}?screen=${screen.harness}&theme=${theme}${screen.query ? `&${screen.query}` : ''}`,
        { waitUntil: 'load' },
      );
      await page.waitForTimeout(400);
      const name = `${screen.harness}-${size.tag}-${theme}`;
      const file = `${OUT}/${name}.png`;
      await page.screenshot({ path: file, fullPage: size.tag === '390' });
      if (fs.statSync(file).size < MIN_BYTES) {
        blanks += 1;
        console.log(`${name}: لقطة فاضية (${fs.statSync(file).size} بايت)`);
      }
      const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
      console.log(`${name}: scrollWidth ${scroll} / viewport ${size.width}`);
      shots += 1;
      await context.close();
    }
  }
}

const cov = coverage();
console.log(`\n${shots} لقطة — التغطية ${cov.covered} من ${cov.total}.`);
for (const screen of SCREENS) {
  if (!screen.harness) console.log(`  لسه: ${screen.name}`);
}

await browser.close();
if (blanks > 0) {
  console.log(`\nفشل: ${blanks} لقطة فاضية من ${shots}.`);
  process.exit(1);
}
console.log(`\n${shots} لقطة سليمة.`);
