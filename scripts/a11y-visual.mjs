/**
 * فحص الوصول (axe) لشاشات المعرض — بند «بصري: 390/1280 في الثيمين + axe»
 * في مصفوفة اختبارات المرحلة 5.
 *
 * مش جزء من البناء ولا من CI (محتاج متصفح مثبّت): بيتشغّل على سيرفر التطوير:
 *
 *   npx vite --port 5178 --strictPort &
 *   node scripts/a11y-visual.mjs
 *
 * مسار axe-core من `AXE_PATH` (افتراضي node_modules/axe-core/axe.min.js) —
 * بنقراه كملف بدل `import` عشان السكربت ما يفرضش حزمة على `npm ci`.
 * بيخرج بكود 1 لو فيه مخالفة خطيرة (serious/critical) عشان يبقى بوابة حقيقية.
 */
import { chromium } from 'playwright';
import fs from 'node:fs';

const AXE_PATH = process.env['AXE_PATH'] ?? 'node_modules/axe-core/axe.min.js';
const BASE = process.env['VISUAL_URL'] ?? 'http://127.0.0.1:5178/visual.html';
const EXE = process.env['CHROME_PATH'] ?? '/usr/bin/google-chrome';

const axeSource = fs.readFileSync(AXE_PATH, 'utf8');
const browser = await chromium.launch({ executablePath: EXE, args: ['--no-sandbox'] });

// كل هدف: شاشة، وأحيانًا حوار مفتوح فوقها (`sheet=void` = ورقة سبب الإلغاء).
const SCREENS = [
  { screen: 'products', query: '' },
  { screen: 'prices', query: '' },
  { screen: 'suppliers', query: '' },
  { screen: 'suppliers', query: '&sheet=void', dialog: true },
  { screen: 'expenses', query: '' },
];
const SIZES = [
  { tag: '390', width: 390, height: 844 },
  { tag: '1280', width: 1280, height: 800 },
];

let serious = 0;
const rows = [];

for (const size of SIZES) {
  for (const theme of ['light', 'dark']) {
    for (const target of SCREENS) {
      const context = await browser.newContext({
        viewport: { width: size.width, height: size.height },
        locale: 'ar-EG',
      });
      const page = await context.newPage();
      await page.goto(`${BASE}?screen=${target.screen}&theme=${theme}${target.query}`, {
        waitUntil: 'load',
      });
      await page.waitForTimeout(600);
      // لو الهدف المفروض ورقة مفتوحة، نتأكد إنها اتفتحت فعلًا قبل ما نحكم بالنظافة.
      if (target.dialog) {
        const open = await page.evaluate(
          () => document.querySelectorAll('[role="dialog"]').length > 0,
        );
        if (!open) {
          console.log(
            `تحذير: ${target.screen}${target.query} — الحوار ما اتفتحش، الفحص مش سارٍ.`,
          );
          serious += 1;
        }
      }
      await page.addScriptTag({ content: axeSource });
      const result = await page.evaluate(async () => {
        const out = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] },
        });
        return {
          violations: out.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.slice(0, 3).map((n) => n.target.join(' ')),
          })),
          // «مش متأكد» مش مخالفة، بس بنطبعه عشان ما نعدّش الصمت نظافة.
          incomplete: out.incomplete.map((v) => v.id),
        };
      });
      const bad = result.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      serious += bad.length;
      const label = `${target.screen}${target.query}`;
      rows.push({
        screen: label,
        size: size.tag,
        theme,
        total: result.violations.length,
        serious: bad.length,
        incomplete: result.incomplete,
      });
      if (bad.length > 0) {
        console.log(`\n${label} ${size.tag} ${theme}:`);
        for (const v of bad) {
          console.log(`  [${v.impact}] ${v.id} — ${v.help}`);
          console.log(`    ${v.nodes.join(' | ')}`);
        }
      }
      await context.close();
    }
  }
}

console.log('\n--- ملخص ---');
for (const row of rows) {
  const unsure = row.incomplete.length > 0 ? ` — مش متأكد: ${row.incomplete.join(', ')}` : '';
  console.log(
    `${row.screen} ${row.size} ${row.theme}: ${row.total} مخالفة، منها ${row.serious} خطيرة${unsure}`,
  );
}

await browser.close();
if (serious > 0) {
  console.log(`\nفشل: ${serious} مخالفة خطيرة.`);
  process.exit(1);
}
console.log('\nنظيف: مفيش مخالفات خطيرة.');
