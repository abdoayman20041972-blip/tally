import { describe, expect, it } from 'vitest';
import { countPendingWork } from '../../src/data/repos/sync-status';

/**
 * عدّاد الشغل المستني الرفع (مراجعة جيمناي هليوم، حرج-1).
 *
 * الباج الأصلي: العدّاد كان بيقرا `ps_crud` بس، وأنواع الإنشاء (صنف/عميل/ترتيب/
 * رصيد افتتاحي) مالهاش صف هناك — فالخروج والتصفير والشارة كانوا بيقولوا «مفيش
 * معلّق» والطابور مليان.
 */
describe('عدّاد العمليات المستنية الرفع', () => {
  it('بيجمع الطابورين مش الأول بس', async () => {
    expect(await countPendingWork({ crud: async () => 2, ops: async () => 3 })).toBe(5);
  });

  it('عملية واحدة في pending_ops من غير أي صف ps_crud بتتحسب', async () => {
    expect(await countPendingWork({ crud: async () => 0, ops: async () => 1 })).toBe(1);
  });

  it('الاتنين فاضيين = صفر (مش null)', async () => {
    expect(await countPendingWork({ crud: async () => 0, ops: async () => 0 })).toBe(0);
  });

  it('فشل أي قراءة = null («مش عارف»)، واللي فوقه بيقفل بأمان', async () => {
    expect(
      await countPendingWork({
        crud: async () => {
          throw new Error('db-locked');
        },
        ops: async () => 0,
      }),
    ).toBeNull();
    expect(
      await countPendingWork({
        crud: async () => 0,
        ops: async () => {
          throw new Error('db-locked');
        },
      }),
    ).toBeNull();
  });
});
