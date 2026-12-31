import { describe, expect, it } from 'vitest';
import { opSpec } from '../../src/data/ops/specs';
import { fakeTx } from './fake-queue-db';

/**
 * تعديل سطر في فاتورة مفتوحة (مراجعة جيمناي هليوم، عالي-4).
 *
 * عمليتين كانت بتضيع من غير ما حد ياخد باله: تعديل كمية على سطر مشال كان
 * بيرجّعه للحياة (لأن `removed` الغايب كان بيتقرأ «false»)، وتعديل سعر ما كانش
 * بيحرّك علم «السعر متعدّل». الاتنين بيمشوا على نفس مسار السيرفر في 0050.
 */

const spec = opSpec('update_sale_line');

function store(): Record<string, Record<string, unknown>[]> {
  return {
    sales: [{ id: 's1', rev: 3, total: 10000 }],
    sale_lines: [
      {
        id: 'l1',
        sale_id: 's1',
        unit: 'kg',
        qty: 1000,
        price_snapshot: 10000,
        original_price_snapshot: 10000,
        price_overridden: 0,
        line_total: 10000,
        removed_at: '2026-12-24T00:00:00.000Z',
        removed_by: 'u1',
      },
    ],
  };
}

describe('تعديل سطر', () => {
  it('تعديل الكمية على سطر مشال ما يرجّعوش للحياة', async () => {
    const data = store();
    await spec?.apply(fakeTx(data), { line_id: 'l1', sale_id: 's1', qty: 2000 }, []);

    const line = data.sale_lines?.[0];
    expect(line).toMatchObject({
      qty: 2000,
      removed_at: '2026-12-24T00:00:00.000Z',
      removed_by: 'u1',
    });
  });

  it('«رجّع السطر» بيمسح الشيل، و«شيل» بيسجّل مين شاله', async () => {
    const back = store();
    await spec?.apply(
      fakeTx(back),
      { line_id: 'l1', sale_id: 's1', removed: false, user_id: 'u1' },
      [],
    );
    expect(back.sale_lines?.[0]).toMatchObject({ removed_at: null, removed_by: null });

    const removed = store();
    await spec?.apply(
      fakeTx(removed),
      { line_id: 'l1', sale_id: 's1', removed: true, user_id: 'u2' },
      [],
    );
    const line = removed.sale_lines?.[0];
    expect(line?.removed_by).toBe('u2');
    expect(typeof line?.removed_at).toBe('string');
  });

  it('علم «السعر متعدّل» بيتحرك مع السعر في الاتجاهين', async () => {
    const over = store();
    await spec?.apply(fakeTx(over), { line_id: 'l1', sale_id: 's1', price: 12000 }, []);
    expect(over.sale_lines?.[0]).toMatchObject({ price_overridden: 1 });

    // رجع السعر لسعره الأصلي؟ العلم لازم يرجع صفر، وإلا السطر بيفضل معلَّم غلط.
    const back = store();
    const line = back.sale_lines?.[0];
    if (line) {
      line.price_overridden = 1;
      line.price_snapshot = 12000;
    }
    await spec?.apply(fakeTx(back), { line_id: 'l1', sale_id: 's1', price: 10000 }, []);
    expect(back.sale_lines?.[0]).toMatchObject({ price_overridden: 0 });
  });

  it('الأعمدة المتأثرة بتتبع الحمولة، مش كل الأعمدة دايمًا', () => {
    expect(spec?.touched?.({ line_id: 'l1', sale_id: 's1', qty: 2000 })).toEqual([
      'qty',
      'price_snapshot',
      'line_total',
      'rev',
    ]);
    expect(spec?.touched?.({ line_id: 'l1', sale_id: 's1', removed: true })).toContain(
      'removed_at',
    );
    expect(spec?.touched?.({ line_id: 'l1', sale_id: 's1', price: 12000 })).toContain(
      'price_overridden',
    );
  });
});
