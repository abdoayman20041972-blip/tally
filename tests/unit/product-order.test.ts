import { describe, expect, it } from 'vitest';
import {
  isProductUnit,
  moveIndex,
  moveItem,
  nextSort,
  orderChanged,
  orderProducts,
  sortItems,
} from '../../src/domain/products';

/** ترتيب الأصناف بأسهم فوق/تحت (بند 6) — مش سحب، والشاشة عربية. */

const rows = [
  { id: 'p2', name: 'بط', sort: 20 },
  { id: 'p1', name: 'فراخ', sort: 10 },
  { id: 'p3', name: 'لحمة', sort: 30 },
];

describe('الوحدات', () => {
  it('التلاتة المسموحة بس', () => {
    expect(isProductUnit('kg')).toBe(true);
    expect(isProductUnit('head')).toBe(true);
    expect(isProductUnit('piece')).toBe(true);
    expect(isProductUnit('kilo')).toBe(false);
  });
});

describe('ترتيب العرض', () => {
  it('بالـsort مش بترتيب الوصول', () => {
    expect(orderProducts(rows).map((row) => row.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('سهم فوق/تحت', () => {
  it('الحركة بتبدّل مع الجار', () => {
    expect(moveIndex(1, 'up', 3)).toBe(0);
    expect(moveIndex(1, 'down', 3)).toBe(2);
  });

  it('أول عنصر لفوق وآخر عنصر لتحت = مفيش حركة', () => {
    expect(moveIndex(0, 'up', 3)).toBe(0);
    expect(moveIndex(2, 'down', 3)).toBe(2);
    expect(moveIndex(5, 'down', 3)).toBe(5);
  });

  it('القايمة الجديدة بتبدّل العنصرين وبترجع نفس المرجع لو مفيش حركة', () => {
    const ids = ['a', 'b', 'c'];
    expect(moveItem(ids, 1, 'up')).toEqual(['b', 'a', 'c']);
    expect(moveItem(ids, 0, 'up')).toBe(ids);
    expect(ids).toEqual(['a', 'b', 'c']);
  });
});

describe('حمولة reorder_products', () => {
  it('الترتيب النهائي كله بأرقام 10، 20، 30', () => {
    expect(sortItems(['p2', 'p1'])).toEqual([
      { product_id: 'p2', sort: 10 },
      { product_id: 'p1', sort: 20 },
    ]);
  });

  it('الصنف الجديد بيجي آخر القايمة', () => {
    expect(nextSort(rows)).toBe(40);
    expect(nextSort([])).toBe(10);
  });

  it('الترتيب اتغيّر فعلًا؟', () => {
    expect(orderChanged(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(orderChanged(['a', 'b'], ['a', 'b'])).toBe(false);
    expect(orderChanged(['a'], ['a', 'b'])).toBe(true);
  });
});
