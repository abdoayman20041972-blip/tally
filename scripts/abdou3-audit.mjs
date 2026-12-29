/**
 * أداة عمل مؤقتة لعبدو٣: لقطات + فحص axe لشاشات أمر 2026-12-30 (14 شاشة).
 *   node scripts/abdou3-audit.mjs <outdir> [--shots-only|--axe-only]
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] ?? '/tmp/shots';
const MODE = process.argv[3] ?? 'both';
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const EXE = process.env['CHROME_PATH'] ?? '/usr/bin/google-chrome';

const SCREENS = [
  'login',
  'home',
  'sale',
  'invoices',
  'customers',
  'day',
  'operations',
  'review',
  'products',
  'prices',
  'suppliers-list',
  'expenses',
  'waste',
  'backup-card',
];

const axePath = process.env['AXE_PATH'] ?? 'node_modules/axe-core/axe.min.js';
const hasAxe = fs.existsSync(axePath);
const axeSource = hasAxe ? fs.readFileSync(axePath, 'utf8') : '';

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });

if (MODE !== 'axe-only') {
  for (const width of [390, 1280]) {
    for (const theme of ['light', 'dark']) {
      for (const screen of SCREENS) {
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : 800 },
          locale: 'ar-EG',
        });
        const page = await context.newPage();
        await page.goto(`${BASE}?screen=${screen}&theme=${theme}`, { waitUntil: 'load' });
        await page.waitForTimeout(350);
        const file = `${OUT}/${screen}-${width}-${theme}.png`;
        await page.screenshot({ path: file, fullPage: width === 390 });
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        console.log(`${screen} ${width} ${theme}: ${fs.statSync(file).size}B scrollW ${sw}`);
        await context.close();
      }
    }
  }
}

if (MODE !== 'shots-only') {
  if (!hasAxe) {
    console.log('NO AXE at ' + axePath);
  } else {
    let total = 0;
    for (const theme of ['light', 'dark']) {
      for (const screen of SCREENS) {
        for (const width of [390, 1280]) {
          const context = await browser.newContext({
            viewport: { width, height: width === 390 ? 844 : 800 },
            locale: 'ar-EG',
          });
          const page = await context.newPage();
          await page.goto(`${BASE}?screen=${screen}&theme=${theme}`, { waitUntil: 'load' });
          await page.waitForTimeout(300);
          await page.addScriptTag({ content: axeSource });
          const res = await page.evaluate(async () => {
            // eslint-disable-next-line no-undef
            return await axe.run(document, {
              runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
            });
          });
          const bad = res.violations.filter(
            (v) => v.impact === 'serious' || v.impact === 'critical',
          );
          if (bad.length) {
            total += bad.length;
            for (const v of bad) {
              const targets = v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ');
              console.log(`AXE ${screen} ${width} ${theme}: ${v.id} (${v.impact}) ${v.nodes.length} — ${targets}`);
            }
          }
          await context.close();
        }
      }
    }
    console.log(`AXE total serious/critical: ${total}`);
  }
}

await browser.close();
