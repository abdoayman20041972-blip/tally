/**
 * الهالك (المرحلة 5، بند 7): كمية بس — مفيش مبلغ في الجدول ولا في الحمولة.
 * التصحيح بيشاور على الهالك الأصلي، ومجموع التصحيحات ما يعدّش كمية الأصل
 * (السقف متحقق على السيرفر في 0060، وهنا بيتعرض الصافي).
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import { listQueued, type QueueDb, type QueueTx } from './pending-ops';
import { wasteNet } from '../../domain/suppliers';

export interface WasteReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export interface WasteDeps {
  db?: QueueDb;
  nudge?: () => void;
}

export interface WasteRow {
  id: string;
  productId: string | null;
  productName: string;
  qty: number;
  unit: string;
  kind: 'waste' | 'correction';
  correctionOf: string | null;
  businessDate: string;
  note: string | null;
  rev: number;
}

function readDb(db?: WasteReadDb): WasteReadDb {
  return db ?? (getDb() as unknown as WasteReadDb);
}

function writeDeps(deps: WasteDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

interface WasteDbRow {
  id: string;
  product_id: string | null;
  product_name: string | null;
  qty: number;
  unit: string;
  kind: string;
  correction_of: string | null;
  business_date: string;
  note: string | null;
  rev: number;
}

/** كل صفوف الهالك للمحل، الأحدث الأول، ومعاها صافي كل أصل في الشاشة. */
export async function listWaste(shopId: string, db?: WasteReadDb): Promise<WasteRow[]> {
  const rows = await readDb(db).getAll<WasteDbRow>(
    `SELECT w.id, w.product_id, p.name AS product_name, w.qty, w.unit, w.kind,
            w.correction_of, w.business_date, w.note, w.rev
       FROM waste_logs w
       LEFT JOIN products p ON p.id = w.product_id AND p.shop_id = w.shop_id
      WHERE w.shop_id = ?
      ORDER BY w.business_date DESC, w.created_at DESC`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    productName: row.product_name ?? '—',
    qty: Number(row.qty ?? 0),
    unit: row.unit,
    kind: row.kind === 'correction' ? 'correction' : 'waste',
    correctionOf: row.correction_of,
    businessDate: row.business_date,
    note: row.note,
    rev: Number(row.rev ?? 0),
  }));
}

/** صافي الهالك لكل أصل (الأصلي ناقص تصحيحاته) — بيتعرض جنب الصف. */
export function netByOrigin(rows: WasteRow[]): Map<string, number> {
  const origins = rows.filter((row) => row.kind === 'waste');
  const map = new Map<string, number>();
  for (const origin of origins) {
    const corrections = rows.filter((row) => row.correctionOf === origin.id);
    map.set(origin.id, wasteNet([origin, ...corrections]));
  }
  return map;
}

export async function listPendingWaste(
  db?: QueueTx,
): Promise<{ opId: string; kind: string; performedAt: string }[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const ops = await listQueued(queue);
  return ops
    .filter((op) => op.kind === 'record_waste' || op.kind === 'correct_waste')
    .map((op) => ({ opId: op.opId, kind: op.kind, performedAt: op.performedAt }));
}

export async function recordWaste(
  input: { shopId: string; productId: string; qty: number; unit: string; note?: string | null },
  deps: WasteDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'record_waste',
    {
      waste_id: crypto.randomUUID(),
      shop_id: input.shopId,
      product_id: input.productId,
      qty: input.qty,
      unit: input.unit,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}

export async function correctWaste(
  input: {
    shopId: string;
    correctionOf: string;
    baseRev: number;
    qty: number;
    unit: string;
    note?: string | null;
  },
  deps: WasteDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'correct_waste',
    {
      waste_id: crypto.randomUUID(),
      shop_id: input.shopId,
      correction_of: input.correctionOf,
      base_rev: input.baseRev,
      qty: input.qty,
      unit: input.unit,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}
