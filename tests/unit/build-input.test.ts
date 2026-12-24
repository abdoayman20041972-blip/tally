import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * مدخلات بناء الإنتاج: معارض التطوير ما تدخلش `dist`.
 *
 * `visual.html` مدخل منفصل لـvite dev بس (مش في `rollupOptions.input`)، وصفحات
 * المعارض (`/ui` و`/customers-preview`) بتتحمّل بتحميل ديناميكي جوّه فرع
 * `import.meta.env.DEV` اللي بيبقى `false` وقت البناء. الاختبار ده بيمنع رجوع
 * استيراد ثابت من غير ما حد ياخد باله، و`scripts/check-dist.mjs` بيتأكد من
 * المخرجات نفسها بعد البناء في CI.
 */
const routes = fs.readFileSync(path.resolve('src/routes.tsx'), 'utf8');
const indexHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
const viteConfig = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
const main = fs.readFileSync(path.resolve('src/main.tsx'), 'utf8');
const app = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');

/** صفحات المعارض: مسار الموديول + الاسم اللي بيتدور عليه في الاستيراد. */
const GALLERY_PAGES = [
  { module: 'features/ui-gallery/UiGalleryPage', name: 'UiGalleryPage' },
  { module: 'features/customers/CustomersPreviewPage', name: 'CustomersPreviewPage' },
];
/** موديولات عرض مالهاش لازمة في الإنتاج. */
const DEV_MODULES = ['UiGalleryPage', 'CustomersPreviewPage', 'review-sample'];

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

describe('مدخلات بناء الإنتاج', () => {
  it('index.html بيدخل main.tsx بس، ومفيش visual', () => {
    const scripts = [...indexHtml.matchAll(/<script[^>]*src="([^"]+)"/g)].map((match) => match[1]);
    expect(scripts).toEqual(['/src/main.tsx']);
    expect(indexHtml).not.toContain('visual');
  });

  it('visual.html مش مدخل بناء في vite', () => {
    expect(viteConfig).not.toContain('visual.html');
    expect(viteConfig).not.toMatch(/\binput\s*:/);
  });

  it('صفحات المعارض بتتحمّل ديناميكيًا من routes.tsx، مفيش استيراد ثابت', () => {
    for (const page of GALLERY_PAGES) {
      expect(routes).not.toContain(`from './${page.module}'`);
      const at = routes.indexOf(page.module);
      expect(at, page.module).toBeGreaterThan(-1);
      // اللي قبل المسار لازم يكون `import(` جوه فرع import.meta.env.DEV.
      expect(routes.slice(Math.max(0, at - 10), at)).toContain('import(');
    }
    expect(routes).toContain('import.meta.env.DEV');
  });

  it('الشل ما بيستوردش صفحات المعارض', () => {
    for (const source of [main, app]) {
      for (const name of DEV_MODULES) expect(source).not.toContain(name);
    }
  });

  it('مفيش موديول في src بيستورد معرض src/visual', () => {
    const offenders = walk(path.resolve('src'))
      .filter((file) => /\.(ts|tsx)$/.test(file) && !file.includes(path.join('src', 'visual')))
      .filter((file) => /from\s+'[^']*\/visual\//.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
