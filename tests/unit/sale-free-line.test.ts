import { describe, expect, it } from 'vitest';
import { SALE_LINE_SPECS } from '../../src/data/ops/specs-sale-lines';

/**
 * الصنف الحرّ (0094): السطر بيتحول لحمولة `add_sale_line` بـ`name` بدل
 * `product_id`. المرآة لازم ترفض اللي السيرفر هيرفضه (الاتنين مع بعض، ولا واحد،
 * اسم طويل، سعر أصلي مختلف) قبل ما العملية تتكتب محليًا.
 */
const spec = SALE_LINE_SPECS.find((entry) => entry.kind === 'add_sale_line');
if (!spec) throw new Error('add_sale_line مش في مرآة المرحلة 3');

const base = {
  sale_id: '11111111-1111-4111-8111-111111111111',
  line_id: '22222222-2222-4222-8222-222222222222',
  device_code: 'A1',
  base_rev: 3,
  qty: 2,
  unit: 'piece',
  price: 5000,
  original_price: 5000,
};

describe('سطر حرّ (0094)', () => {
  it('بيتبني بـname من غير product_id', () => {
    const payload = spec.payload({ ...base, free_name: '  كيس بلاستيك  ' });
    expect(payload).toEqual({
      sale_id: base.sale_id,
      line_id: base.line_id,
      device_code: 'A1',
      base_rev: 3,
      qty: 2,
      unit: 'piece',
      price: 5000,
      original_price: 5000,
      name: 'كيس بلاستيك',
    });
  });

  it('سطر الصنف المسجّل ما فيهوش name', () => {
    const payload = spec.payload({
      ...base,
      product_id: '33333333-3333-4333-8333-333333333333',
    });
    expect(payload).toMatchObject({ product_id: '33333333-3333-4333-8333-333333333333' });
    expect(payload).not.toHaveProperty('name');
  });

  it('صنف واسم مع بعض → مرفوض', () => {
    expect(
      spec.payload({
        ...base,
        product_id: '33333333-3333-4333-8333-333333333333',
        free_name: 'كيس بلاستيك',
      }),
    ).toBeNull();
  });

  it('ولا صنف ولا اسم → مرفوض', () => {
    expect(spec.payload({ ...base })).toBeNull();
  });

  it('اسم فاضي بعد القص → مرفوض', () => {
    expect(spec.payload({ ...base, free_name: '   ' })).toBeNull();
  });

  it('اسم أطول من 80 حرفًا → مرفوض', () => {
    expect(spec.payload({ ...base, free_name: 'ا'.repeat(81) })).toBeNull();
    expect(spec.payload({ ...base, free_name: 'ا'.repeat(80) })).not.toBeNull();
  });

  it('السطر الحرّ مالوش سعر أصلي مختلف عن السعر', () => {
    expect(
      spec.payload({ ...base, free_name: 'كيس بلاستيك', original_price: 6000 }),
    ).toBeNull();
  });

  it('كمية أو سعر بره الحدود → مرفوض', () => {
    expect(spec.payload({ ...base, free_name: 'كيس بلاستيك', qty: 0 })).toBeNull();
    expect(
      spec.payload({ ...base, free_name: 'كيس بلاستيك', price: 0, original_price: 0 }),
    ).toBeNull();
  });
});
