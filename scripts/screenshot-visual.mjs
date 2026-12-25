/**
 * لقطات المعرض البصري (بند 6 و7) — بيتشغّل على سيرفر التطوير:
 *
 *   npx vite --port 5178 &
 *   node scripts/screenshot-visual.mjs /tmp/shots
 *
 * بيلتقط 390px و1280px في الثيمين، والشارة أوفلاين، وفشل الدفعة، والأرقام
 * العربية والفاصلة الملتبسة. بيستخدم كروم المثبّت على الجهاز (مش بيحمّل متصفح).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const OUT = process.argv[2] ?? '/tmp/shots';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const exe = '/usr/bin/google-chrome';

const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });

async function open(query, width, height, { offline = false, fullPage = false } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    locale: 'ar-EG',
    deviceScaleFactor: 1,
  });
  if (offline) {
    await context.addInitScript(() => {
      Object.defineProperty(window.navigator, 'onLine', { get: () => false, configurable: true });
    });
  }
  const page = await context.newPage();
  // `networkidle` ما بيجييش على سيرفر التطوير: قناة HMR بتفضل مفتوحة، فالانتظار
  // بيفضل معلّق لحد المهلة. `load` + مهلة صغيرة بيكفي إن الشاشة ترسم.
  await page.goto(`${BASE}${query}`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  return { context, page, fullPage };
}

async function shot(name, opts, fn) {
  const { context, page, fullPage } = await open(opts.query, opts.width, opts.height, opts);
  if (fn) await fn(page);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
  console.log(name, 'scrollWidth', overflow, 'viewport', opts.width);
  await context.close();
}

const SIZES = [
  { tag: '390', width: 390, height: 844 },
  { tag: '1280', width: 1280, height: 800 },
];

for (const size of SIZES) {
  for (const theme of ['light', 'dark']) {
    await shot(`products-${size.tag}-${theme}`, {
      query: `?screen=products&theme=${theme}`,
      ...size,
      fullPage: size.tag === '390',
    });
    await shot(`prices-${size.tag}-${theme}`, {
      query: `?screen=prices&theme=${theme}`,
      ...size,
    });
    // المرحلة 5: كشف حساب المورد والمصروفات (بند 4 من مصفوفة الاختبارات).
    await shot(`suppliers-${size.tag}-${theme}`, {
      query: `?screen=suppliers&theme=${theme}`,
      ...size,
      fullPage: size.tag === '390',
    });
    await shot(`expenses-${size.tag}-${theme}`, {
      query: `?screen=expenses&theme=${theme}`,
      ...size,
    });
  }
}

// الشارة أوفلاين + ملاحظة الحفظ أوفلاين
for (const size of SIZES) {
  await shot(`prices-offline-${size.tag}-light`, {
    query: '?screen=prices&theme=light',
    ...size,
    offline: true,
  });
}

// فشل الدفعة: تعديل سعر ثم «حفظ الكل» والسيرفر بيرفض (price_conflict)
for (const size of SIZES) {
  await shot(
    `prices-batch-failed-${size.tag}-light`,
    { query: '?screen=prices&theme=light&fail=1', ...size },
    async (page) => {
      await page.locator('.price-input').first().fill('140');
      await page.getByRole('button', { name: 'حفظ الكل' }).click();
      await page.waitForTimeout(400);
      console.log('  banner:', await page.locator('.banner').innerText());
    },
  );
}

// ورقة إضافة صنف
await shot(
  'products-sheet-390-light',
  { query: '?screen=products&theme=light', width: 390, height: 844 },
  async (page) => {
    await page.getByRole('button', { name: 'أضف صنف' }).first().click();
    await page.waitForTimeout(300);
  },
);

// الأرقام العربية + الفاصلة الملتبسة داخل الشاشة الحقيقية
await shot(
  'prices-numerals-390-light',
  { query: '?screen=prices&theme=light', width: 390, height: 844 },
  async (page) => {
    const inputs = page.locator('.price-input');
    await inputs.nth(0).fill('\u0661\u0664\u0660');
    await inputs.nth(1).fill('1,200');
    await page.getByRole('button', { name: 'حفظ الكل' }).click();
    await page.waitForTimeout(300);
    console.log('  count:', await page.locator('.save-bar__count').innerText());
    console.log('  error:', await page.locator('.field__error').first().innerText());
  },
);

// الشارة نصها إيه فعلاً في الحالة الطبيعية
{
  const { context, page } = await open('?screen=products&theme=light', 390, 844);
  console.log('pill:', await page.locator('.sync-pill').innerText());
  await context.close();
}

await browser.close();
console.log('done');
