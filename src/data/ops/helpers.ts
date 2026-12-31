/** أدوات مشتركة بين مواصفات العمليات: تحويل القيم وUPDATE آمن لصف واحد. */
import type { OpTarget, OpTx } from './types';
import { safeColumn, safeTable } from './types';

export function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

export function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** UPDATE لصف واحد بأعمدة معروفة، أو null لو الصف مش موجود. */
export async function updateRow(
  tx: OpTx,
  table: string,
  id: string,
  columns: Record<string, unknown>,
): Promise<boolean> {
  const names = Object.keys(columns).filter(safeColumn);
  if (names.length === 0) return false;
  const assignments = names.map((name) => `${name} = ?`).join(', ');
  const values = names.map((name) => columns[name] as string | number | null);
  await tx.execute(`UPDATE ${table} SET ${assignments} WHERE id = ?`, [...values, id]);
  return true;
}

export function idsOf(targets: OpTarget[], table: string): string[] {
  return targets.filter((target) => target.table === table).map((target) => target.id);
}

/** UPSERT صف كامل بأعمدة معروفة (المفاتيح من صفوف السيرفر) — للمصالحة. */
export async function upsertRow(
  tx: OpTx,
  table: string,
  row: Record<string, unknown>,
): Promise<boolean> {
  const id = row.id;
  if (typeof id !== 'string' || !safeTable(table)) return false;
  const names = Object.keys(row).filter((name) => safeColumn(name));
  if (names.length === 0) return false;
  const values = names.map((name) => {
    const value = row[name];
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === undefined || value === null) return null;
    if (typeof value === 'object') return JSON.stringify(value);
    return value as string | number;
  });
  const placeholders = names.map(() => '?').join(', ');
  await tx.execute(
    `INSERT OR REPLACE INTO ${table} (id, ${names.join(', ')}) VALUES (?, ${placeholders})`,
    [id, ...values],
  );
  return true;
}
