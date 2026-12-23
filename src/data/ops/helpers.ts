/** أدوات مشتركة بين مواصفات العمليات: تحويل القيم وUPDATE آمن لصف واحد. */
import type { OpTarget, OpTx } from './types';
import { safeColumn } from './types';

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

