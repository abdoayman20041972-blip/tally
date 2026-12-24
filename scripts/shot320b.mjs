import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = '/downloads/shots320b';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const targets = [
  { name: 'customers', url: 'http://127.0.0.1:5178/customers-preview' },
  { name: 'customers-dark', url: 'http://127.0.0.1:5178/customers-preview?theme=dark' },
];
for (const t of targets) {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 720 }, locale: 'ar-EG', deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(t.url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    txt: (document.body.innerText || '').slice(0, 120),
    overflowers: [...document.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 5).map((el) => el.tagName + '.' + (el.className || '').toString().slice(0, 40)),
  }));
  await page.screenshot({ path: `${OUT}/${t.name}-320.png`, fullPage: true });
  console.log(t.name, 'scrollWidth', info.sw, 'overflow', JSON.stringify(info.overflowers), '|', info.txt.replace(/\n/g, ' / ').slice(0, 80));
  await ctx.close();
}
await browser.close();
