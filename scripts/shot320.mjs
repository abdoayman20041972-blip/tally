import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = '/downloads/shots320';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:5178/visual.html';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const screens = ['products', 'prices', 'customers', 'review'];
for (const screen of screens) {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 320, height: 720 }, locale: 'ar-EG', deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.goto(`${BASE}?screen=${screen}&theme=${theme}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    const info = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      bw: document.body.scrollWidth,
      overflowers: [...document.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map((el) => el.tagName + '.' + (el.className || '').toString().slice(0, 40)),
    }));
    await page.screenshot({ path: `${OUT}/${screen}-320-${theme}.png`, fullPage: true });
    console.log(screen, theme, 'scrollWidth', info.sw, 'client', info.cw, 'overflow', JSON.stringify(info.overflowers));
    await ctx.close();
  }
}
await browser.close();
