import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { NAV_MORE, isVisible } from '../../src/app/nav-items';

/**
 * تاب «تجربة المزامنة» للمالك بس (قرار 24 ديسمبر — قفل دَين 23 ديسمبر).
 *
 * كان مفتوح لكل دور أثناء قبول المرحلة 1، والكاشير كان بيقدر يوصل من التاب أو
 * من المسار للمسح القسري وإعادة تحميل الجهاز والدخول بحساب تاني. الاختبار
 * بيحرس الإغلاق: مسار محروس بالمالك، وتاب ما يظهرش لأي دور تاني، وشارة
 * المزامنة ما بتنقلش الكاشير للمسار.
 */
const routes = fs.readFileSync('src/routes.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const settings = fs.readFileSync('src/features/settings/SettingsPage.tsx', 'utf8');
const debt = fs.readFileSync('DEBT.md', 'utf8');

const cashier = { signedIn: true, role: 'cashier' as const, permissions: {} };
const owner = { signedIn: true, role: 'owner' as const, permissions: {} };

describe('تاب «تجربة المزامنة»: للمالك بس', () => {
  it('مسار /poc ملفوف بـRequireSession وRequireOwner', () => {
    expect(routes).toMatch(
      /path="\/poc"[\s\S]*?<RequireSession>[\s\S]*?<RequireOwner>[\s\S]*?<PocPage \/>[\s\S]*?<\/RequireOwner>[\s\S]*?<\/RequireSession>/,
    );
    // الحارس متورّد ومستخدم، مش مكتوب في تعليق.
    expect(routes).toMatch(/import \{ RequireOwner \} from '\.\/features\/auth\/RequireOwner';/);
  });

  it('تاب /poc ما يظهرش للكاشير، وبيظهر للمالك', () => {
    const poc = NAV_MORE.find((item) => item.to === '/poc');
    expect(poc?.visibility).toEqual({ kind: 'owner' });
    expect(poc && isVisible(poc, cashier)).toBe(false);
    expect(poc && isVisible(poc, owner)).toBe(true);
  });

  it('شارة المزامنة ما بتنقلش الكاشير لمسار /poc', () => {
    expect(app).toMatch(
      /onClick=\{signedIn && permissions\.role === 'owner' \? \(\) => navigate\('\/poc'\) : undefined\}/,
    );
  });

  it('رابط «مسح بيانات الجهاز» في الإعدادات لسه للمالك بس', () => {
    expect(settings).toMatch(/\{owner \? \(\s*<Link[^>]*to="\/poc"[\s\S]*?\) : null\}/);
  });

  it('الدَين متسجل مقفول في DEBT.md', () => {
    expect(debt).toMatch(/تاب «تجربة المزامنة»: اتقفل/);
    expect(debt).toMatch(/RequireOwner/);
    expect(debt).toMatch(/route-guards\.test\.ts/);
  });
});
