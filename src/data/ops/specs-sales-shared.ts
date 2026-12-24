/**
 * أدوات مشتركة لمواصفات البيع (المرحلة 3): صف محلي، وزيادة rev، والمصالحة.
 * الأقسام التانية (`specs-sale-lines` و`specs-sale-finalize` و`specs-collect`)
 * بتستورد من هنا، فمفيش نسختين من نفس الكتابة.
 */
import type { OpSpec, OpTarget, OpTx } from './types';
import { num, text, updateRow } from './helpers';
import { NOTE_MAX, piastres, PRICE_MAX, PRICE_MIN, RECEIPT_SHAPE, dateOk } from './limits';
import { lineTotal } from '../../domain/sale';

export const KG_MIN = 1;
export const KG_MAX = 100000;
export const COUNT_MAX = 10000;
export const MAX_LINES = 50;
export const AMOUNT_MAX = 100000000;
export const BASE_REV_MAX = 1000000;
export const DIGEST_SHAPE = /^[0-9a-f]{64}$/;
export const SALE_DEVICE_SHAPE = /^[A-Za-z0-9-]{1,20}$/;

export function qtyOkForUnit(unit: string, qty: number): boolean {
  if (unit === 'kg') return qty >= KG_MIN && qty <= KG_MAX;
  return qty >= 1 && qty <= COUNT_MAX;
}

export async function insertRow(
  tx: OpTx,
  table: string,
  columns: Record<string, unknown>,
): Promise<void> {
  const names = Object.keys(columns);
  const placeholders = names.map(() => '?').join(', ');
  const values = names.map((name) => {
    const value = columns[name];
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === undefined) return null;
    return value as string | number | null;
  });
  await tx.execute(`INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${placeholders})`, [
    ...values,
  ]);
}

/** بيزوّد rev الفاتورة محليًا — نفس اللي السيرفر بيعمله في كل عملية ناجحة. */
export async function bumpRev(tx: OpTx, saleId: string): Promise<void> {
  await tx.execute('UPDATE sales SET rev = rev + 1 WHERE id = ?', [saleId]);
}

export function saleTarget(saleId: string): OpTarget {
  return { table: 'sales', id: saleId };
}

