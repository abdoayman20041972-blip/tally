import { describe, expect, it } from 'vitest';
import { listProducts } from '../../src/data/repos/products';

/**
 * فلتر المحل في قراءة الأصناف (المرحلة 2، بند 6 و7 — مراجعة ما قبل النشر).
 *
 * `listCustomers` كان مفلتر بالمحل من الأول، و`listProducts` لأ: القاعدة
 * المحلية ممكن يكون فيها صفوف محل تاني (عضوية في أكتر من محل، أو صفوف سابقة
 * على نفس الجهاز)، فشاشة الأصناف وأسعار اليوم كانت بتعرض أصناف مش بتاعة المحل
 * وأي تعديل عليها يرجع مرفوض من السيرفر.
 */

interface Call {
  sql: string;
  params: unknown[];
}

function readDb(rows: Record<string, unknown>[]) {
  const calls: Call[] = [];
  return {
    calls,
    async getAll<T>(sql: string, params: unknown[]): Promise<T[]> {
      calls.push({ sql, params });
      return rows as T[];
    },
  };
}

describe('قراءة الأصناف مفلترة بالمحل', () => {
  it('الاستعلام بيفلتر بـshop_id وبياخد المحل من الجلسة', async () => {
    const db = readDb([]);
    await listProducts('shop-1', db);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.sql).toMatch(/WHERE shop_id = \?/);
    expect(db.calls[0]?.params).toEqual(['shop-1']);
  });

  it('الصفوف الراجعة بتتحول للشكل اللي الشاشة بتقراه', async () => {
    const db = readDb([
      { id: 'p1', name: 'فراخ', unit: 'kg', price: 12000, sort: 1, active: 1 },
      { id: 'p2', name: 'بط', unit: 'kg', price: null, sort: 2, active: 0 },
    ]);
    const rows = await listProducts('shop-1', db);

    expect(rows).toEqual([
      { id: 'p1', name: 'فراخ', unit: 'kg', price: 12000, sort: 1, active: true },
      { id: 'p2', name: 'بط', unit: 'kg', price: 0, sort: 2, active: false },
    ]);
  });
});
