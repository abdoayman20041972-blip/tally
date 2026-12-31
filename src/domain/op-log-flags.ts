/**
 * تفاصيل دفعة الأسعار في سجل العمليات (خطة المرحلة 3، سطر 204).
 *
 * السيرفر بيكتب `op_log.flags = {items: [...], count, changed}` للدفعة، وكل
 * عنصر فيه الصنف والوحدة والسعر القديم والجديد. الصف بيوصف الدفعة في سطر واحد،
 * والتفاصيل بتتقرا من هنا.
 *
 * التحليل دفاعي: `flags` نص جاي من السيرفر، وأي شكل مش متوقع بيرجع `null` بدل
 * ما الصف يفتح على ورقة فاضية أو الشاشة تقع.
 */
export interface PriceBatchItem {
  productId: string;
  name: string;
  unit: string;
  oldPrice: number;
  newPrice: number;
}

export interface PriceBatchDetail {
  items: PriceBatchItem[];
  count: number;
  changed: number;
}

function num(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function itemOf(raw: unknown): PriceBatchItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const productId = text(row.product_id);
  const name = text(row.name);
  const oldPrice = num(row.old_price);
  const newPrice = num(row.new_price);
  if (!productId || !name || oldPrice === null || newPrice === null) return null;
  return {
    productId,
    name,
    unit: text(row.unit) ?? 'piece',
    oldPrice,
    newPrice,
  };
}

/** دفعة أسعار من `flags`، أو `null` لو مش دفعة أسعار مفهومة. */
export function parsePriceBatch(flags: string | null | undefined): PriceBatchDetail | null {
  if (!flags) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(flags);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const raw = (parsed as { items?: unknown }).items;
  if (!Array.isArray(raw)) return null;
  const items = raw.map(itemOf).filter((item): item is PriceBatchItem => item !== null);
  if (items.length === 0) return null;
  const count = num((parsed as { count?: unknown }).count) ?? items.length;
  const changed = num((parsed as { changed?: unknown }).changed) ?? items.length;
  return { items, count, changed };
}
