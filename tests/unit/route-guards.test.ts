import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { NAV_MORE, isVisible } from '../../src/app/nav-items';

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

  it('تاب /poc في التنقل بيظهر مع أي جلسة، مش للمالك بس', () => {
    // التنقل اتنقل من App.tsx لـapp/nav-items.ts في بند 5 من المرحلة 2،
    // والقاعدة نفسها: المدخل ده محكوم بالجلسة، مش بالدور.
    const poc = NAV_MORE.find((item) => item.to === '/poc');
    expect(poc?.visibility).toEqual({ kind: 'session' });
    expect(poc && isVisible(poc, { signedIn: true, role: 'cashier', permissions: {} })).toBe(true);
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
