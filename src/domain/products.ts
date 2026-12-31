/**
 * منطق الأصناف (المرحلة 2، بند 6).
 *
 * كل القرارات هنا دوال نقية: الوحدات، الترتيب بأسهم فوق/تحت (مش سحب — الشاشة
 * عربية RTL والسحب بيبقى ملتبس)، وقيم `sort` اللي بتتبعت للسيرفر. الشاشة
 * بتقرا النتيجة بس، فالقواعد بتتختبر من غير متصفح.
 */

/** الوحدات الثلاثة في عقد 0031 — أي قيمة تانية بترفض على السيرفر. */
export const PRODUCT_UNITS = ['kg', 'piece', 'head'] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

/** خطوة الترتيب: 10، 20، 30… بتسيب مساحة لإدخال صنف بين اتنين بعدين. */
export const SORT_STEP = 10;
export const SORT_MAX = 9999;

export function isProductUnit(value: string): value is ProductUnit {
  return (PRODUCT_UNITS as readonly string[]).includes(value);
}

/** قيمة الوحدة من القاعدة المحلية (نص) لوحدة معروفة، وأي حاجة غريبة = كيلو. */
export function toUnit(value: string): ProductUnit {
  return isProductUnit(value) ? value : 'kg';
}

export interface ProductLike {
  id: string;
  name: string;
  sort: number;
}

/** ترتيب العرض: `sort` وبعده الاسم — نفس ترتيب الاستعلام المحلي. */
export function orderProducts<T extends ProductLike>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    a.sort === b.sort ? a.name.localeCompare(b.name, 'ar') : a.sort - b.sort,
  );
}

/** موضع جديد لعنصر واحد: فوق = -1، تحت = +1، وبره الحدود = مفيش حركة. */
export function moveIndex(index: number, direction: 'up' | 'down', length: number): number {
  const next = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= length) return index;
  if (next < 0 || next >= length) return index;
  return next;
}

/** بترجّع قايمة جديدة بالتبديل، أو نفس المرجع لو الحركة مش ممكنة. */
export function moveItem<T>(items: T[], index: number, direction: 'up' | 'down'): T[] {
  const target = moveIndex(index, direction, items.length);
  if (target === index) return items;
  const copy = [...items];
  const moved = copy[index] as T;
  copy[index] = copy[target] as T;
  copy[target] = moved;
  return copy;
}

/**
 * حمولة `reorder_products`: الترتيب النهائي كله بأرقام 10، 20، 30…
 * بنبعت القايمة كلها مش المتغيّر بس، عشان الترتيب يبقى ذرّي ومفيش فجوات.
 */
export function sortItems(ids: string[]): { product_id: string; sort: number }[] {
  return ids.map((id, index) => ({ product_id: id, sort: (index + 1) * SORT_STEP }));
}

/** ترتيب صنف جديد: آخر القايمة. */
export function nextSort(rows: ProductLike[]): number {
  const max = rows.reduce((acc, row) => (row.sort > acc ? row.sort : acc), 0);
  const next = max + SORT_STEP;
  return next > SORT_MAX ? SORT_MAX : next;
}

/** الترتيب اتغيّر فعلًا؟ (الشاشة ما بتبعتش عملية من غير تغيير) */
export function orderChanged(before: string[], after: string[]): boolean {
  return before.length !== after.length || before.some((id, index) => id !== after[index]);
}
