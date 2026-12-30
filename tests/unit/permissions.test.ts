import { describe, expect, it } from 'vitest';
import { canDo, isPermissionKey, PERMISSION_KEYS } from '../../src/domain/permissions';
import { NAV_MORE, NAV_PRIMARY, isVisible, visibleNav } from '../../src/app/nav-items';

const owner = { signedIn: true, role: 'owner' as const, permissions: {} };
const cashierAll = {
  signedIn: true,
  role: 'cashier' as const,
  permissions: { daily_prices: true, manage_products: false },
};
const cashierNoPrices = {
  signedIn: true,
  role: 'cashier' as const,
  permissions: { daily_prices: false },
};

describe('قرار الصلاحية', () => {
  it('المالك عنده كل حاجة من غير ما يقرا المفاتيح', () => {
    for (const key of PERMISSION_KEYS) expect(canDo('owner', {}, key)).toBe(true);
  });

  it('الكاشير بياخد المفتاح المفتوح بس', () => {
    expect(canDo('cashier', { daily_prices: true }, 'daily_prices')).toBe(true);
    expect(canDo('cashier', { daily_prices: false }, 'daily_prices')).toBe(false);
    expect(canDo('cashier', { daily_prices: true }, 'manage_products')).toBe(false);
  });

  it('الدور المش معروف أو المفتاح الغايب = ممنوع (fail-closed)', () => {
    expect(canDo(null, { daily_prices: true }, 'daily_prices')).toBe(false);
    expect(canDo('cashier', {}, 'daily_prices')).toBe(false);
  });

  it('المفاتيح المعروفة بس بتتقبل', () => {
    expect(isPermissionKey('daily_prices')).toBe(true);
    expect(isPermissionKey('sell_everything')).toBe(false);
    expect(PERMISSION_KEYS).toHaveLength(21);
  });
});

describe('مداخل التنقل', () => {
  const prices = NAV_MORE.find((item) => item.to === '/prices');
  const products = NAV_MORE.find((item) => item.to === '/products');

  it('«الأصناف» للمالك بس — الكاشير ما بيشوفهاش', () => {
    expect(products && isVisible(products, owner)).toBe(true);
    expect(products && isVisible(products, cashierAll)).toBe(false);
  });

  it('«الأسعار» حسب daily_prices (بند 13 المؤجل)', () => {
    expect(prices && isVisible(prices, owner)).toBe(true);
    expect(prices && isVisible(prices, cashierAll)).toBe(true);
    expect(prices && isVisible(prices, cashierNoPrices)).toBe(false);
  });

  it('قفل الصلاحية بيشيل المدخل من الشريط كله', () => {
    const before = visibleNav(NAV_MORE, cashierAll).map((item) => item.to);
    const after = visibleNav(NAV_MORE, cashierNoPrices).map((item) => item.to);
    expect(before).toContain('/prices');
    expect(after).not.toContain('/prices');
  });

  it('من غير جلسة مفيش أي مدخل', () => {
    const none = visibleNav([...NAV_PRIMARY, ...NAV_MORE], {
      signedIn: false,
      role: null,
      permissions: {},
    });
    expect(none).toEqual([]);
  });

  it('الشريط السفلي 4 مداخل بس — الباقي في «المزيد» (29 ديسمبر)', () => {
    expect(NAV_PRIMARY.map((item) => item.to)).toEqual(['/', '/sale', '/invoices', '/customers']);
    expect(NAV_MORE.length).toBeGreaterThan(10);
  });

  it('«تجربة المزامنة» و«سجل الأخطاء» خرجوا من التنقل خالص', () => {
    const targets = NAV_MORE.map((item) => item.to);
    expect(targets).not.toContain('/poc');
    expect(targets).not.toContain('/logs');
  });

  it('«سجل الأخطاء» و«عن التطبيق» مكانهم جوه الإعدادات، مش في قايمة التنقل', () => {
    // قرار المستخدم (30 ديسمبر 2026): العنصرين دول بيتكرروا في الإعدادات
    // وفي القايمة، فاتشالوا من القايمة.
    expect(NAV_MORE.some((item) => item.to === '/client-errors')).toBe(false);
    expect(NAV_MORE.some((item) => item.to === '/about')).toBe(false);
  });
});
