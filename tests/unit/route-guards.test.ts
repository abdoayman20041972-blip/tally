import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

/**
 * الشاشة اللي جواها أدوات مسح بيانات الجهاز ودخول تجريبي بالإيميل والباسورد
 * ما تفتحش للكاشير — مش بالتصفح بس: بالمسار، وبالتاب في الشريط السفلي.
 */
const routes = fs.readFileSync('src/routes.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const settings = fs.readFileSync('src/features/settings/SettingsPage.tsx', 'utf8');

describe('أدوات المالك مقفولة على الكاشير', () => {
  it('مسار /poc ملفوف بـRequireOwner جوه RequireSession', () => {
    expect(routes).toMatch(
      /path="\/poc"[\s\S]*?<RequireSession>[\s\S]*?<RequireOwner>[\s\S]*?<PocPage \/>[\s\S]*?<\/RequireOwner>[\s\S]*?<\/RequireSession>/,
    );
  });

  it('تاب /poc في الشريط السفلي بيتعرض للمالك بس', () => {
    expect(app).toMatch(/\{owner \? \(\s*<NavLink[^>]*to="\/poc"[\s\S]*?\) : null\}/);
  });

  it('رابط «مسح بيانات الجهاز» في الإعدادات للمالك بس', () => {
    expect(settings).toMatch(/\{owner \? \(\s*<Link[^>]*to="\/poc"[\s\S]*?\) : null\}/);
  });
});
