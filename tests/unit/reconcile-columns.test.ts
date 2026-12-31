import { beforeEach, describe, expect, it } from 'vitest';
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import { clearQueueDirty } from '../../src/data/repos/pending-ops';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * المصالحة بترجّع الأعمدة اللي العملية كتبتها بس (مراجعة ميوز جولة ١، حرج-٢).
 *
 * اللقطة بتتاخد وقت العملية. لو جهاز تاني غيّر عمود تاني بعد كده، إرجاع الصف
 * كله من اللقطة بيمسح التغيير الحقيقي ده، وPowerSync مش هيعيد تنزيل الصف لأنه
 * ما اتعملوش تحديث محلي — فالقيمة الغلط تفضل.
 */

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

describe('مصالحة الأعمدة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('الرفض بيرجّع السعر بس، واسم اتغيّر على جهاز تاني بيفضل', async () => {
    const db = fakeDb(store());
    await submitOp(
      'set_prices',
      { items: [{ product_id: 'p1', price: 13000, base_price: 12000 }] },
      { db, nudge: () => undefined },
    );
    expect(db.store.products?.find((row) => row.id === 'p1')?.price).toBe(13000);

    // جهاز تاني غيّر الاسم في نفس الوقت ونزل بالمزامنة قبل الرفض.
    const row = db.store.products?.find((item) => item.id === 'p1');
    if (row) row.name = 'فراخ بلدي';

    const result = await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'bad_price' } }),
    });

    expect(result.rejected).toBe(1);
    const after = db.store.products?.find((item) => item.id === 'p1');
    expect(after?.price).toBe(12000); // القيمة المتفائلة رجعت
    expect(after?.name).toBe('فراخ بلدي'); // تعديل الجهاز التاني ما اتمسحش
    clearQueueDirty();
  });

  it('تعديل الاسم بيرجّع الاسم بس، والسعر اللي جاي من المزامنة بيفضل', async () => {
    const db = fakeDb(store());
    await submitOp(
      'update_product',
      { product_id: 'p1', name: 'فراخ طازة' },
      { db, nudge: () => undefined },
    );

    const row = db.store.products?.find((item) => item.id === 'p1');
    if (row) row.price = 12500;

    await drainPendingOps({
      db,
      call: async () => ({ data: { status: 'rejected', reason: 'bad_payload' } }),
    });

    const after = db.store.products?.find((item) => item.id === 'p1');
    expect(after?.name).toBe('فراخ'); // الاسم رجع من اللقطة
    expect(after?.price).toBe(12500); // السعر الجاي من المزامنة ما اتمسحش
    clearQueueDirty();
  });
});
