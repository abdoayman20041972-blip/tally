/**
 * فحص الوصول الكامل (خطة المرحلة ٧، بند ٧): كل شاشة مربوطة في المعرض × 390/1280
 * × الثيمين، بـaxe وقواعد WCAG 2.1 AA، وفحص overflow من ٣٢٠ لـ١٩٢٠.
 *
 *   npx vite --port 5178 --strictPort &
 *   node scripts/a11y-all.mjs
 *
 * بيخرج بكود 1 لو فيه مخالفة serious/critical، أو overflow على أي عرض.
 * الشاشات اللي لسه مش مربوطة بتتطبع في الآخر مع التغطية.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import { HARNESS_SCREENS, SCREENS, coverage } from './screens.mjs';

const AXE_PATH = process.env['AXE_PATH'] ?? 'node_modules/axe-core/axe.min.js';
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const EXE = process.env['CHROME_PATH'] ?? '/usr/bin/google-chrome';
const WIDTHS = [320, 390, 768, 1280, 1920];

const axeSource = fs.readFileSync(AXE_PATH, 'utf8');
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });

let serious = 0;
let overflow = 0;
// شاشة فاضية بتعدّي axe من غير ولا مخالفة، فالبوابة كانت هتبقى خضرا على صفحة
// بيضا. بنشترط نص حقيقي في `<main>` لكل شاشة (مراجعة مالك: ما نسمحش بالمرور
// على صفحة فاضية).
const MIN_TEXT = 30;
let blank = 0;
const rows = [];

for (const theme of ['light', 'dark']) {
  for (const screen of HARNESS_SCREENS) {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 800 },
        locale: 'ar-EG',
      });
      const page = await context.newPage();
      await page.goto(
        `${BASE}?screen=${screen.harness}&theme=${theme}${screen.query ? `&${screen.query}` : ''}`,
        { waitUntil: 'load' },
      );
      await page.waitForTimeout(400);
      const textLength = await page.evaluate(
        () => (document.querySelector('main')?.innerText ?? '').trim().length,
      );
      const isEmpty = textLength < MIN_TEXT;
      if (isEmpty) {
        blank += 1;
        console.log(`\n${screen.name} ${width} ${theme}: شاشة فاضية (${textLength} حرف)`);
      }
      await page.addScriptTag({ content: axeSource });
      const result = await page.evaluate(async () => {
        const out = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        });
        return {
          violations: out.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
          })),
          incomplete: out.incomplete.map((v) => v.id),
        };
      });
      const bad = result.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      serious += bad.length;
      rows.push({
        screen: screen.name,
        width,
        theme,
        empty: isEmpty,
        total: result.violations.length,
        serious: bad.length,
        incomplete: result.incomplete,
      });
      if (bad.length > 0) {
        console.log(`\n${screen.name} ${width} ${theme}:`);
        for (const v of bad) console.log(`  [${v.impact}] ${v.id} — ${v.nodes.join(' | ')}`);
      }
      await context.close();
    }
  }
}

// فحص العرض: مفيش سكرول أفقي على أي عرض من ٣٢٠ لـ١٩٢٠.
for (const screen of HARNESS_SCREENS) {
  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: 800 },
      locale: 'ar-EG',
    });
    const page = await context.newPage();
    await page.goto(`${BASE}?screen=${screen.harness}&theme=light`, { waitUntil: 'load' });
    await page.waitForTimeout(250);
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
    if (scroll > width + 1) {
      overflow += 1;
      console.log(`overflow: ${screen.name} @${width} → scrollWidth ${scroll}`);
    }
    await context.close();
  }
}

console.log('\n--- ملخص ---');
for (const row of rows) {
  const unsure = row.incomplete.length > 0 ? ` — مش متأكد: ${row.incomplete.join(', ')}` : '';
  console.log(
    `${row.screen} ${row.width} ${row.theme}: ${row.empty ? 'فاضية، ' : ''}${row.total} مخالفة، منها ${row.serious} خطيرة${unsure}`,
  );
}
const cov = coverage();
console.log(`\nالتغطية: ${cov.covered} من ${cov.total} شاشة مربوطة بالمعرض.`);
for (const screen of SCREENS) {
  if (!screen.harness) console.log(`  لسه: ${screen.name}`);
}

await browser.close();
if (serious > 0 || overflow > 0 || blank > 0) {
  console.log(`\nفشل: ${serious} مخالفة خطيرة، ${overflow} overflow، ${blank} شاشة فاضية.`);
  process.exit(1);
}
console.log('\nنظيف: مفيش مخالفات خطيرة ولا overflow ولا شاشة فاضية.');
