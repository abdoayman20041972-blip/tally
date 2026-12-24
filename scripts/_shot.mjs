import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = '/downloads/shots1000';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const w of [1000, 1279]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 760 }, locale: 'ar-EG' });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:5178/visual.html?screen=prices&theme=light', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const geo = await page.evaluate(() => {
    const bar = document.querySelector('.save-bar');
    const nav = document.querySelector('nav, .navbar, [class*="nav"]');
    const b = bar?.getBoundingClientRect();
    const n = nav?.getBoundingClientRect();
    return { bar: b && { top: Math.round(b.top), bottom: Math.round(b.bottom) }, nav: n && { top: Math.round(n.top), bottom: Math.round(n.bottom) }, h: window.innerHeight };
  });
  await page.screenshot({ path: `${OUT}/prices-${w}.png` });
  console.log(w, JSON.stringify(geo));
  await ctx.close();
}
await browser.close();
