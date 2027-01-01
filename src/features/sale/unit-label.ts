/** اسم الوحدة اللي بيظهر جوه خانة السعر وجانب الكمية (خطة 10.3: النص من i18n). */
import { t } from '../../i18n/ar';
import type { Unit } from '../../domain/sale';

const KEYS = {
  kg: 'saleUnitKg',
  piece: 'saleUnitPiece',
  head: 'saleUnitHead',
} as const;

export function unitLabel(unit: Unit | string): string {
  return t(KEYS[unit as Unit] ?? KEYS.piece);
}
