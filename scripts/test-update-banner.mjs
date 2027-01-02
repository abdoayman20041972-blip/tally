/**
 * فحص زر التحديث الحقيقي (2 يناير 2027): البانر اتشال من التطبيق في 1 يناير
 * والتحديث بقى صف في «الإعدادات العامة». الاختبار القديم كان بيدور على زرار
 * البانر «حدّث الآن» فبقى يفشل كل مرة. دلوقتي بيفتح الإعدادات، يستنى زرار
 * «تحديث الآن» في صف التحديث، يتأكد إنه جوه الشاشة ومش مغطى، يكليكه، ويتأكد
 * إن فعل التحديث اتنفذ من غير ما الصفحة تتنقل.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const outDir = process.argv[2] ?? '/tmp/update-banner';
fs.mkdirSync(outDir, { recursive: true });
const executablePath = process.env['CHROME_PATH'] ?? chromium.executablePath();
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });

async function verify(width, height, theme) {
  const page = await browser.newPage({ viewport: { width, height }, locale: 'ar-EG' });
  await page.goto(`${base}?screen=settings&theme=${theme}&update=1`, { waitUntil: 'load' });
  const button = page.getByRole('button', { name: 'تحديث الآن' });
  await button.waitFor({ state: 'visible' });
  // المستخدم بيوصل للصف بالسكرول؛ بعد السكرول لازم الزرار يبقى باين كامل ومش
  // تحت الشريط السفلي الثابت.
  await button.scrollIntoViewIfNeeded();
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
    throw new Error(`settings ${width}px ${theme}: update button is outside the viewport`);
  }
  if (!target.buttonOwnsHit) {
    throw new Error(
      `settings ${width}px ${theme}: center of update button is hit by ${target.hitTag}.${target.hitClass}`,
    );
  }

  await page.screenshot({
    path: path.join(outDir, `update-row-${width}-${theme}.png`),
  });

  const beforeUrl = page.url();
  await button.click();
  await page.getByTestId('update-applied').waitFor({ state: 'visible' });
  if (page.url() !== beforeUrl) {
    throw new Error(
      `settings ${width}px ${theme}: click navigated away instead of invoking the update action`,
    );
  }
  console.log(
    `settings ${width}px ${theme}: hit target is update button; update action fired; URL unchanged`,
  );
  await page.close();
}

try {
  for (const [width, height] of [
    [390, 844],
    [1280, 800],
  ]) {
    for (const theme of ['light', 'dark']) {
      await verify(width, height, theme);
    }
  }
} finally {
  await browser.close();
}
console.log(`screenshot: ${path.join(outDir, 'update-row-390-light.png')}`);
