/**
 * الفاتورة الحالية واللي قبلها بس (طلب المستخدم، 1 يناير 2027).
 *
 * الشريط فوق ما يعرضش كل الفواتير المفتوحة — الباقي بيتشاف من صفحة الفواتير.
 * الترتيب جاي من `listOpen` (opened_at)، فبناخد شريحة حوالين المفتوحة دلوقتي.
 */
import type { SaleRow } from '../../data/repos/sales';

export function visibleTabs(sales: SaleRow[], activeId: string | null): SaleRow[] {
  if (sales.length <= 2) return sales;
  const index = sales.findIndex((row) => row.id === activeId);
  if (index < 0) return sales.slice(0, 2);
  return sales.slice(Math.max(0, index - 1), index + 1);
}
