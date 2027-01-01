import { describe, expect, it } from 'vitest';
import { backTargetFor } from '../../src/app/back-target';

/**
 * زر الرجوع الموحّد (بند 10): كل شاشة ليها أب واحد معروف، والتابات الأساسية
 * من غير زر خالص. الخريطة دي هي اللي بتحدد مكان الزر وظهوره.
 */
describe('الصفحة السابقة لكل مسار', () => {
  it('التابات الأساسية وشاشة الدخول من غير رجوع', () => {
    for (const path of ['/', '/sale', '/invoices', '/customers', '/login', '/does-not-exist']) {
      expect(backTargetFor(path)).toBeNull();
    }
  });

  it('مداخل «المزيد» بترجع لشاشة «المزيد»', () => {
    const entries = [
      '/settings',
      '/operations',
      '/day',
      '/audit',
      '/review',
      '/products',
      '/prices',
      '/suppliers',
      '/expenses',
      '/waste',
      '/reports/day',
      '/reports/month',
      '/reports/count',
      '/reports/statement',
    ];
    for (const path of entries) {
      expect(backTargetFor(path)).toBe('/more');
    }
  });

  it('«المزيد» بترجع للرئيسية', () => {
    expect(backTargetFor('/more')).toBe('/');
  });

  it('شاشات المالك الفرعية بترجع للإعدادات', () => {
    for (const path of ['/cashiers', '/permissions', '/client-errors', '/logs', '/about']) {
      expect(backTargetFor(path)).toBe('/settings');
    }
  });

  it('شاشات التفاصيل بترجع لقايمتها', () => {
    expect(backTargetFor('/suppliers/sup-1')).toBe('/suppliers');
    expect(backTargetFor('/invoices/sale-9/edit')).toBe('/invoices');
  });

  it('الشرطة الزايدة في آخر المسار ما بتغيّرش النتيجة', () => {
    expect(backTargetFor('/settings/')).toBe('/more');
    expect(backTargetFor('/reports/month/')).toBe('/more');
  });
});
