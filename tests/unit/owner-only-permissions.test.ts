import { describe, expect, it } from 'vitest';
import {
  OWNER_ONLY_PERMISSIONS,
  PERMISSION_KEYS,
  canDo,
  isOwnerOnlyPermission,
} from '../../src/domain/permissions';

/**
 * 0034: الأصناف وحد الدين مالك-بس على السيرفر، والمفتاح فضل في الجدول. الشاشة
 * بتعرضهم «مالك بس»، والاختبار بيحرس إن القايمة مطابقة للمفتاحين دول بالظبط:
 * أي مفتاح زيادة هنا بيقفل حاجة الكاشير لسه بيستخدمها، وأي واحد ناقص بيرجّع
 * زرار بيوعد بحاجة السيرفر بيرفضها.
 */
describe('مفاتيح مالك-بس', () => {
  it('حد الدين ورد الرصيد الدائن بس', () => {
    // `set_credit_limit` من 0034 (المرحلة 3)، و`refund_customer_credit` من 0076
    // (المرحلة 4، ع-4) — الاتنين مالك-بس على السيرفر.
    expect([...OWNER_ONLY_PERMISSIONS].sort()).toEqual([
      'refund_customer_credit',
      'set_credit_limit',
    ]);
  });

  it('والمفتاحين لسه في قايمة الـ19 (الصفوف ما اتشالتش)', () => {
    for (const key of OWNER_ONLY_PERMISSIONS) {
      expect(PERMISSION_KEYS).toContain(key);
    }
  });

  it('أي مفتاح تاني مش مالك-بس', () => {
    const others = PERMISSION_KEYS.filter(
      (key) => !(OWNER_ONLY_PERMISSIONS as readonly string[]).includes(key),
    );
    for (const key of others) {
      expect(isOwnerOnlyPermission(key)).toBe(false);
    }
  });

  it('المالك بيعمل الحاجة حتى لو المفتاح مقفول، والكاشير لا', () => {
    expect(canDo('owner', {}, 'manage_products')).toBe(true);
    expect(canDo('cashier', { manage_products: true }, 'manage_products')).toBe(true);
    // المفتاح بيفتح في الواجهة القديمة، والسيرفر هو اللي بيرفض (0034).
    // الهالك على manage_products (0058)، والخطة بتحط الهالك في قايمة الكاشير —
    // فالمفتاح بقى معروض للتفعيل ويفتح الهالك بس (جولة الفحص الخارجي، متوسط-9).
    expect(isOwnerOnlyPermission('manage_products')).toBe(false);
  });
});
