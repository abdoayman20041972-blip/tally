import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * «الجهاز ليس جهاز بيع» ما بقاش موجود (قرار المستخدم، 30 ديسمبر 2026):
 * الهوية بالإيميل وكلمة السر، ومفيش تسجيل أجهزة ولا كود بيمنع شغل.
 *
 * الاختبار ده حارس انحدار: بيرجع يمسك أي حد يضيف بوابة جهاز على مسار البيع
 * أو التحصيل أو أي شاشة تجهيز من القايمة. الفحص على المصدر نفسه، زي
 * `rules.test.ts`، لأن المطلوب هو غياب المنع مش سلوك دالة معينة.
 */
function source(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('مفيش بوابة جهاز على مسار البيع', () => {
  it('عمليات البيع والتحصيل ما بترفضش بكود الجهاز', () => {
    for (const path of ['src/app/sale-ops.ts', 'src/app/collect-ops.ts']) {
      const code = source(path);
      expect(code).not.toContain('device_not_sale');
      expect(code).not.toContain('assertSaleDevice');
      expect(code).not.toContain('isPlaceholderCode');
    }
  });

  it('شاشة البيع ما بتوقفش على تسجيل الجهاز', () => {
    for (const path of ['src/features/sale/SalePage.tsx', 'src/features/sale/SaleScreen.tsx']) {
      const code = source(path);
      expect(code).not.toContain('hasSaleDevice');
      expect(code).not.toContain('useDeviceSetup');
      expect(code).not.toContain('deviceGate');
    }
  });

  it('إعداد الجهاز مش في قايمة التنقّل', () => {
    expect(source('src/app/nav-items.ts')).not.toContain("'/device'");
  });
});
