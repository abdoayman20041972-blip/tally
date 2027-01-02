import { beforeEach, describe, expect, it } from 'vitest';
import { priceEdit } from '../../src/domain/prices';
import { submitOp } from '../../src/data/write-gate';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * تعديل سعر صنف واحد (2 يناير 2027): من صفحة الأصناف ومن شاشة البيع.
 *
 * الاختبار بيغطي حاجتين: قراءة الرقم (نفس `parsePrice` بتاع شاشة الأسعار)،
 * وإن الحفظ بيسلك نفس مسار البوابة — عملية `set_prices` واحدة بحمولة فيها
 * `base_price`، يعني نفس العقد اللي على السيرفر.
 */
describe('priceEdit', () => {
  it('بيقرا الأرقام العربية ويحوّلها قروش', () => {
    expect(priceEdit('p1', 0, '١٣٠')).toEqual({
      kind: 'save',
      item: { product_id: 'p1', price: 13000, base_price: 0 },
    });
  });

  it('بيقرا الكسور العشرية بالقروش', () => {
    expect(priceEdit('p1', 12000, '130.50')).toEqual({
      kind: 'save',
      item: { product_id: 'p1', price: 13050, base_price: 12000 },
    });
  });

  it('نفس السعر الحالي = مفيش عملية تتبعت', () => {
    expect(priceEdit('p1', 13000, '130')).toEqual({ kind: 'noop' });
  });

  it('بيرفض الخانة الفاضية', () => {
    expect(priceEdit('p1', 0, '')).toEqual({ kind: 'error', error: 'empty' });
  });

  it('بيرفض فاصلة الآلاف الملتبسة', () => {
    expect(priceEdit('p1', 0, '1,200')).toEqual({ kind: 'error', error: 'ambiguous' });
  });

  it('بيرفض الصفر (السيرفر بيرفضه بنفس الحد)', () => {
    expect(priceEdit('p1', 0, '0')).toEqual({ kind: 'error', error: 'min' });
  });
});

describe('حفظ سعر صنف واحد من البوابة', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  function store(): FakeStore {
    return { products: products.map((row) => ({ ...row })) };
  }

  it('عملية set_prices واحدة، والسعر بيتطبق محليًا والعملية في الطابور', async () => {
    const db = fakeDb(store());
    const edit = priceEdit('p1', 12000, '١٣٥');
    expect(edit.kind).toBe('save');
    if (edit.kind !== 'save') return;

    await submitOp('set_prices', { items: [edit.item] }, { db });

    const queue = db.store.pending_ops ?? [];
    expect(queue).toHaveLength(1);
    const op = queue[0] as Record<string, unknown>;
    expect(op.kind).toBe('set_prices');
    expect(op.status).toBe('queued');
    const payload = JSON.parse(String(op.payload)) as {
      items: { product_id: string; price: number; base_price: number }[];
    };
    expect(payload.items).toEqual([{ product_id: 'p1', price: 13500, base_price: 12000 }]);
    // الكتابة المتفائلة: الصف المحلي أخد السعر الجديد في نفس المعاملة.
    expect(db.store.products?.find((row) => row.id === 'p1')?.price).toBe(13500);
  });

  it('سعر بره الحد ما بيتكتبش ولا بيدخل الطابور', async () => {
    const db = fakeDb(store());
    const edit = priceEdit('p1', 12000, '100000000');
    expect(edit.kind).toBe('error');
    await expect(
      submitOp(
        'set_prices',
        { items: [{ product_id: 'p1', price: 0, base_price: 12000 }] },
        { db },
      ),
    ).rejects.toThrow('bad-values');
    expect(db.store.pending_ops ?? []).toHaveLength(0);
  });
});
