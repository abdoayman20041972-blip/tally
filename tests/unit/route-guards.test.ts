import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

/**
 * قرار 23 ديسمبر: تاب «تجربة المزامنة» ومساره مفتوحين لكل دور داخل مؤقتًا،
 * عشان قبول المرحلة 1 محتاج سطح كتابة على جهاز الكاشير.
 *
 * الاختبار بيحرس القرار في الاتجاهين: مفيش حارس مالك على المسار أو التاب دلوقتي،
 * والدَين (إرجاع الحارس قبل الإنتاج) مكتوب في DEBT.md بالخطوات — فمش ممكن يضيع
 * في زحمة تعديلات بعد كده.
 */
const routes = fs.readFileSync('src/routes.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const settings = fs.readFileSync('src/features/settings/SettingsPage.tsx', 'utf8');
const debt = fs.readFileSync('DEBT.md', 'utf8');

describe('تاب «تجربة المزامنة»: مفتوح مؤقتًا، والدَين مسجل', () => {
  it('مسار /poc ملفوف بـRequireSession بس — مفيش حارس مالك مؤقتًا', () => {
    expect(routes).toMatch(/path="\/poc"[\s\S]*?<RequireSession>[\s\S]*?<PocPage \/>/);
    expect(routes).not.toMatch(/<RequireOwner>/);
  });

  it('تاب /poc في الشريط السفلي بيظهر مع أي جلسة، مش للمالك بس', () => {
    expect(app).toMatch(/\{signedIn \? \(\s*<NavLink[^>]*to="\/poc"[\s\S]*?\) : null\}/);
    expect(app).not.toMatch(/ownerGate === 'owner'/);
  });

  it('رابط «مسح بيانات الجهاز» في الإعدادات لسه للمالك بس', () => {
    expect(settings).toMatch(/\{owner \? \(\s*<Link[^>]*to="\/poc"[\s\S]*?\) : null\}/);
  });

  it('الدَين مكتوب: البوابة ترجع على /poc والتاب قبل الإنتاج', () => {
    expect(debt).toMatch(/تجربة المزامنة/);
    expect(debt).toMatch(/RequireOwner/);
    expect(debt).toMatch(/owner-gate-resilience\.test\.ts/);
  });
});
