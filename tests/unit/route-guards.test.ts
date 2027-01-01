import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { NAV_MORE } from '../../src/app/nav-items';

/**
 * حراسة أسطح التطوير بعد تلميع 29 ديسمبر:
 *
 * «تجربة المزامنة» كانت تاب في التنقل ووصل من الإعدادات وشارة المزامنة. الشاشة
 * بقيت مسار تطوير بس (بيتشال من بناء الإنتاج)، والمسح القسري/إعادة التحميل
 * بقوا كارت إعدادات للمالك. «سجل الأخطاء» كمان اتشال من التنقل واتضم لأخطاء
 * الأجهزة (مالك بس).
 */
const routes = fs.readFileSync('src/routes.tsx', 'utf8');
const extra = fs.readFileSync('src/app/extra-routes.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const settings = fs.readFileSync('src/features/settings/OwnerSettings.tsx', 'utf8');
const nav = fs.readFileSync('src/app/nav-items.ts', 'utf8');
const clientErrors = fs.readFileSync('src/features/logs/ClientErrorsScreen.tsx', 'utf8');

describe('«تجربة المزامنة»: مسار تطوير بس', () => {
  it('المسار متحوّط في فرع DEV ومحمي بالمالك', () => {
    expect(routes).toMatch(/\{extraRoutes\(\)\}/);
    expect(extra).toMatch(/const DevPocPage = import\.meta\.env\.DEV/);
    expect(extra).toMatch(
      /path="\/poc"[\s\S]*?<RequireSession>[\s\S]*?<RequireOwner>[\s\S]*?<DevPocPage \/>[\s\S]*?<\/RequireOwner>[\s\S]*?<\/RequireSession>/,
    );
    expect(extra).toMatch(/import \{ RequireOwner \} from '\.\.\/features\/auth\/RequireOwner';/);
  });

  it('ما بقاش في التنقل ولا في الإعدادات ولا في شارة المزامنة', () => {
    expect(NAV_MORE.map((item) => item.to)).not.toContain('/poc');
    expect(nav).not.toMatch(/to: '\/poc'/);
    expect(settings).not.toMatch(/to="\/poc"/);
    expect(app).not.toMatch(/navigate\('\/poc'\)/);
  });

  it('المسح القسري وإعادة التحميل بقوا كارت «بيانات الجهاز» للمالك', () => {
    expect(settings).toMatch(/import \{ DeviceDataCard \} from '\.\/DeviceDataCard';/);
    // القسم كله للمالك، فالكارت بيتحط من غير شرط جوه `OwnerSettings`.
    expect(settings).toMatch(/<DeviceDataCard \/>/);
  });
});

describe('«سجل الأخطاء»: اتضم لأخطاء الأجهزة', () => {
  it('ما بقاش في التنقل', () => {
    expect(NAV_MORE.map((item) => item.to)).not.toContain('/logs');
  });

  it('المسار للمالك بس', () => {
    expect(extra).toMatch(
      /path="\/logs"[\s\S]*?<RequireSession>[\s\S]*?<RequireOwner>[\s\S]*?<LogsPage \/>[\s\S]*?<\/RequireOwner>[\s\S]*?<\/RequireSession>/,
    );
  });

  it('شاشة أخطاء الأجهزة فيها مدخل للسجل المحلي', () => {
    expect(clientErrors).toMatch(/to="\/logs"/);
  });
});
