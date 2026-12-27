/**
 * مساعدات تحقق مشتركة بين أنواع المرحلة 5 على الكلاينت.
 * كل واحدة بتطابق دالة على السيرفر: `is_valid_uuid_text` و`is_valid_optional_text`
 * و`is_valid_piastres` و`is_valid_date_text` (0058/0059).
 */
import { dateOk, NAME_MAX, noteOk, PHONE_MAX, PHONE_MIN, PHONE_SHAPE, piastres } from './limits';
import { text } from './helpers';

export function uuid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value)
    ? value
    : null;
}

/** `null` أو نص ≤ 500 — نفس `is_valid_optional_text` على السيرفر. */
export function optionalNote(value: unknown): boolean {
  return value === null || value === undefined || noteOk(value);
}

/**
 * هاتف: `null` = سيب القيمة زي ما هي، `''` = امسحها، وغير كده 3..32 بالشكل
 * المسموح. نفس تلات الحالات في `is_valid_phone_text` على السيرفر (0059).
 */
export function optionalPhone(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed === '') return true;
  return trimmed.length >= PHONE_MIN && trimmed.length <= PHONE_MAX && PHONE_SHAPE.test(trimmed);
}

export function optionalName(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const name = text(value);
  return name !== null && name.trim().length > 0 && name.trim().length <= NAME_MAX;
}

export function optionalAmount(value: unknown, min: number, max: number): boolean {
  if (value === null || value === undefined) return true;
  return piastres(value, min, max);
}

export function optionalDate(value: unknown): boolean {
  return value === null || value === undefined || dateOk(value);
}

export function optionalUuid(value: unknown): boolean {
  return value === null || value === undefined || uuid(value) !== null;
}
