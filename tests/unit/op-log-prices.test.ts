import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parsePriceBatch } from '../../src/domain/op-log-flags';
import { groupOperations, type OperationRow } from '../../src/domain/op-log-group';
import { OperationsSections } from '../../src/features/operations/OperationsSections';
import { ar } from '../../src/i18n/ar';

/**
 * تفاصيل دفعة الأسعار في سجل العمليات (خطة المرحلة 3، سطر 204): الصف بيتفتح
 * على `flags.items`، والتحليل بيمنع ورقة فاضية أو شاشة واقعة على شكل غريب.
 */

const FLAGS = JSON.stringify({
  items: [
    { product_id: 'p1', name: 'طماطم', unit: 'kg', old_price: 12000, new_price: 13500 },
    { product_id: 'p2', name: 'بطاطس', unit: 'piece', old_price: 5000, new_price: 6000 },
  ],
  count: 3,
  changed: 2,
});

function priceRow(flags: string | null): OperationRow {
  return {
    id: 'op-price-1',
    at: '2026-12-26T09:00:00.000Z',
    by: 'user-a',
    kind: 'set_prices',
    summary: 'أسعار اليوم: 2 من 3 صنف',
    by_name: 'عبده',
    flags,
  };
}

function render(row: OperationRow): string {
  return renderToStaticMarkup(
    createElement(OperationsSections, { sections: groupOperations([row]) }),
  );
}

describe('تفاصيل دفعة الأسعار', () => {
  it('بتقرا الأصناف والسعرين من flags', () => {
    const detail = parsePriceBatch(FLAGS);
    expect(detail?.items).toHaveLength(2);
    expect(detail?.items[0]).toMatchObject({ productId: 'p1', oldPrice: 12000, newPrice: 13500 });
    expect(detail?.changed).toBe(2);
    expect(detail?.count).toBe(3);
  });

  it('شكل غريب أو فاضي بيرجع null بدل ورقة فاضية', () => {
    expect(parsePriceBatch(null)).toBeNull();
    expect(parsePriceBatch('')).toBeNull();
    expect(parsePriceBatch('مش JSON')).toBeNull();
    expect(parsePriceBatch(JSON.stringify({ items: [] }))).toBeNull();
    expect(parsePriceBatch(JSON.stringify({ items: [{ name: 'بدون معرّف' }] }))).toBeNull();
    expect(parsePriceBatch(JSON.stringify({ count: 3 }))).toBeNull();
  });

  it('صف الأسعار بيظهر كزر تفاصيل، وغيره لأ', () => {
    const withBatch = render(priceRow(FLAGS));
    expect(withBatch).toContain(ar.operationsPricesOpen);
    expect(withBatch).toContain('أسعار اليوم: 2 من 3 صنف');

    const noBatch = render(priceRow(null));
    expect(noBatch).not.toContain(ar.operationsPricesOpen);
    expect(noBatch).toContain('أسعار اليوم: 2 من 3 صنف');
  });
});
