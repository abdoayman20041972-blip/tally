import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [name, w, h, theme] of [['sup-390-light', 390, 844, 'light'], ['sup-1280-dark', 1280, 800, 'dark'], ['exp-390-light', 390, 844, 'light']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ar-EG' });
  const p = await ctx.newPage();
  const screen = name.startsWith('exp') ? 'expenses' : 'suppliers';
  await p.goto(`http://127.0.0.1:5178/visual.html?screen=${screen}&theme=${theme}`, { waitUntil: 'load' });
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `/downloads/shots/check-${name}.png`, fullPage: name.includes('390') });
  console.log(name, await p.evaluate(() => document.documentElement.scrollWidth));
  await ctx.close();
}
await b.close();
