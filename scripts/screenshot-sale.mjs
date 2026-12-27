/**
 * لقطات شاشة البيع (بند 6، المرحلة 3) — بيتشغّل على سيرفر التطوير:
 *
 *   npx vite --port 5178 &
 *   node scripts/screenshot-sale.mjs /tmp/shots-sale
 *
 * بيلتقط 390px و1280px في الثيم الفاتح، وقفل المراجعة (ع-6) على 390.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] ?? '/tmp/shots-sale';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const exe = '/usr/bin/google-chrome';

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });

async function shot(name, query, width, height, fn) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'ar-EG',
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}${query}`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  if (fn) await fn(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
  const scroll = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log(name, 'scrollWidth', scroll, 'viewport', width);
  await context.close();
}

await shot('sale-390-light', '?screen=sale&theme=light', 390, 844);
await shot('sale-1280-light', '?screen=sale&theme=light', 1280, 800);
await shot('sale-390-locked', '?screen=sale&theme=light&review=1', 390, 844, async (page) => {
  await page.locator('.sale__bar-button').click({ force: true });
  await page.waitForTimeout(400);
  const status = await page.locator('.sale__message').first().innerText();
  const disabled = await page
    .getByRole('button', { name: 'إتمام' })
    .isDisabled()
    .catch(() => 'n/a');
  console.log('  lock message:', status, '| finish disabled:', disabled);
});
await shot('day-390-light', '?screen=day&theme=light', 390, 844);
await shot('day-1280-light', '?screen=day&theme=light', 1280, 800);
await browser.close();
console.log('done');
