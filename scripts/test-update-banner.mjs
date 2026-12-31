import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const outDir = process.argv[2] ?? '/tmp/update-banner';
fs.mkdirSync(outDir, { recursive: true });
const executablePath = process.env['CHROME_PATH'] ?? chromium.executablePath();
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function verify(screen, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, locale: 'ar-EG' });
  await page.goto(`${base}?screen=${screen}&theme=light&update=1`, { waitUntil: 'load' });
  const button = page.getByRole('button', { name: 'حدّث الآن' });
  await button.waitFor({ state: 'visible' });
  const target = await button.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      x,
      y,
      hitTag: hit?.tagName ?? null,
      hitClass: typeof hit?.className === 'string' ? hit.className : '',
      buttonOwnsHit: hit === element || element.contains(hit),
      fullyInViewport:
        rect.left >= 0 &&
        rect.top >= 0 &&
        rect.right <= document.documentElement.clientWidth &&
        rect.bottom <= document.documentElement.clientHeight,
    };
  });
  if (!target.fullyInViewport) {
    throw new Error(`${screen} ${width}px: update button is outside the viewport`);
  }
  if (!target.buttonOwnsHit) {
    throw new Error(
      `${screen} ${width}px: center of update button is hit by ${target.hitTag}.${target.hitClass}`,
    );
  }

  if (screen === 'login') {
    await page.screenshot({ path: path.join(outDir, `update-banner-login-${width}.png`) });
  } else if (screen === 'customers' && width === 1280) {
    await page.screenshot({ path: path.join(outDir, 'update-banner-clickable.png') });
  }

  const beforeUrl = page.url();
  await button.click();
  await page.getByTestId('update-applied').waitFor({ state: 'visible' });
  if (page.url() !== beforeUrl) {
    throw new Error(
      `${screen} ${width}px: click navigated away instead of invoking the update action`,
    );
  }
  console.log(
    `${screen} ${width}px: hit target is update button; update action fired; URL unchanged`,
  );
  await page.close();
}

try {
  for (const screen of [
    'customers',
    'products',
    'prices',
    'sale',
    'suppliers',
    'expenses',
    'about',
  ]) {
    await verify(screen, 1280, 800);
  }
  await verify('customers', 390, 844);
  await verify('login', 1280, 800);
  await verify('login', 390, 844);
} finally {
  await browser.close();
}
console.log(`screenshot: ${path.join(outDir, 'update-banner-clickable.png')}`);
console.log(
  `login screenshots: ${path.join(outDir, 'update-banner-login-1280.png')}, ${path.join(outDir, 'update-banner-login-390.png')}`,
);
