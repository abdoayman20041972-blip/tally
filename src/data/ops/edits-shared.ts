/**
 * أدوات مشتركة بين أنواع المرحلة 4 (0067): قراءة الحمولة من الشاشة،
 * والتحقق المحلي اللي بيطابق `validate_edit_operation`، ومصالحة `current`.
 */
import type { OpTx } from './types';
import { safeTable } from './types';
import { num, text, upsertRow } from './helpers';
import {
  DEPENDS_ON_MAX,
  EDIT_LINES_MAX,
  EDIT_LINES_MIN,
  EDIT_QTY_MAX,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
} from './limits';
import type { Unit } from '../../domain/edit';

export interface LineInput {
  lineId: string;
  productId: string | null;
  qty: number;
  unit: Unit;
  price: number;
  originalPrice: number;
  removed: boolean;
}

const UNITS = new Set(['kg', 'piece', 'head']);

export function readLines(raw: unknown): LineInput[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length < EDIT_LINES_MIN || raw.length > EDIT_LINES_MAX) return null;
  const seen = new Set<string>();
  const lines: LineInput[] = [];
  for (const item of raw) {
    const row = (item ?? {}) as Record<string, unknown>;
    const lineId = text(row.lineId);
    const unit = text(row.unit);
    const qty = num(row.qty);
    const price = num(row.price);
    const original = num(row.originalPrice);
    const removed = row.removed;
    if (!lineId || seen.has(lineId)) return null;
    if (!unit || !UNITS.has(unit)) return null;
    if (qty === null || !piastres(qty, 0, EDIT_QTY_MAX)) return null;
    if (price === null || !piastres(price, PRICE_MIN, PRICE_MAX)) return null;
    if (original === null || !piastres(original, 0, PRICE_MAX)) return null;
    if (typeof removed !== 'boolean') return null;
    if (!removed && qty < 1) return null;
    seen.add(lineId);
    lines.push({
      lineId,
      productId: text(row.productId),
      qty,
      unit: unit as Unit,
      price,
      originalPrice: original,
      removed,
    });
  }
  return lines;
}

export function readSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const snapshot = raw as Record<string, unknown>;
  const rev = num(snapshot.rev);
  const total = num(snapshot.total);
  const paid = num(snapshot.paid_cash);
  const credit = num(snapshot.on_credit);
  const digest = text(snapshot.lines_digest);
  if (rev === null || total === null || paid === null || credit === null || !digest) return null;
  return snapshot;
}

export function dependsOn(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === 'string').slice(0, DEPENDS_ON_MAX);
}

export function settleOf(raw: unknown): 'credit' | 'refund' {
  return raw === 'refund' ? 'refund' : 'credit';
}

/** أعمدة الجدول المحلي — المصالحة بتكتب فيها بس. */
async function localColumns(tx: OpTx, table: string): Promise<Set<string>> {
  try {
    const rows = await tx.getAll<{ name: string }>(`PRAGMA table_info(${table})`, []);
    return new Set(rows.map((row) => row.name));
  } catch {
    return new Set();
  }
}

/** مصالحة متعددة الكيانات (بند 2): `current.tables` بترجّع صفوف الفاتورة. */
export async function restoreTables(tx: OpTx, current: Record<string, unknown>): Promise<void> {
  const tables = (current.tables ?? {}) as Record<string, unknown>;
  for (const [table, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows) || !safeTable(table)) continue;
    // أعمدة السيرفر اللي مش موجودة محليًا كانت بتلغي معاملة المصالحة كلها
    // (INSERT OR REPLACE بعمود غريب) والقيم المتفائلة تفضل (جولة 2 عالي-9).
    const local = await localColumns(tx, table);
    // جدول مش موجود محليًا (PRAGMA بيرجع فاضي) معناها إن الجدول ده مش جزء من
    // نسخة الجهاز: الكتابة عليه كانت بترمي خطأ وتعلّق الطابور كله في المصالحة
    // (مراجعة ميوز، جولة 3 عالي-9). الجدول الموجود دايمًا له أعمدة.
    if (local.size === 0) continue;
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const source = row as Record<string, unknown>;
      const filtered: Record<string, unknown> = {};
      for (const [name, value] of Object.entries(source)) {
        if (local.has(name)) filtered[name] = value;
      }
      await upsertRow(tx, table, filtered);
    }
  }
  // السطور الشبحية: تعديل ضاف سطرًا وروح مراجعة كان بيسيب السطر في الفاتورة
  // المحلية (الـupsert مش بيمسح الغايب)، فالسطر يدخل الأساس الجاي (مراجعة
  // ميوز، عالي-19). اللي مش في `current` بيتشال.
  const sale = Array.isArray(tables.sales)
    ? (tables.sales[0] as Record<string, unknown> | undefined)
    : undefined;
  const saleId = typeof sale?.id === 'string' ? sale.id : null;
  const lines = tables.sale_lines;
  // وجود الجدول محليًا شرط للحذف كمان، مش للكتابة بس: جهاز مفيهوش sale_lines
  // كان الـDELETE بيرمي عليه فتلغي المعاملة كلها والطابور يعلّق (مراجعة ميوز،
  // جولة 4 عالي-2).
  const localLines = saleId && Array.isArray(lines) ? await localColumns(tx, 'sale_lines') : null;
  if (saleId && Array.isArray(lines) && localLines && localLines.size > 0) {
    const ids = lines
      .map((row) => (row && typeof row === 'object' ? (row as Record<string, unknown>).id : null))
      .filter((id): id is string => typeof id === 'string');
    const keep = ids.length > 0 ? ` AND id NOT IN (${ids.map(() => '?').join(',')})` : '';
    await tx.execute(`DELETE FROM sale_lines WHERE sale_id = ?${keep}`, [saleId, ...ids]);
  }
}
