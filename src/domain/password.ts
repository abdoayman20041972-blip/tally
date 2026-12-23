/**
 * قواعد باسورد الكاشير (المرحلة 1، بند 6): المالك يولّد باسورد أو يكتبه بنفسه.
 * الملف نقي — من غير شبكة ومن غير حالة — عشان يتغطى بالاختبارات، ونفس القاعدة
 * متكررة على السيرفر في supabase/functions/manage-accounts/logic.ts (MIN_PASSWORD).
 */

export type PasswordMode = 'generated' | 'typed';

/** أقل طول مسموح. الرقم ده هو نفسه MIN_PASSWORD على السيرفر. */
export const MIN_PASSWORD_LENGTH = 8;

export type PasswordProblem = 'too_short' | 'mismatch';

/** فحص الباسورد المكتوب: الطول الأول، وبعدين التطابق مع التأكيد. */
export function validateTypedPassword(
  password: string,
  confirmation: string,
): PasswordProblem | null {
  if (password.length < MIN_PASSWORD_LENGTH) return 'too_short';
  if (password !== confirmation) return 'mismatch';
  return null;
}

/**
 * جسم الطلب حسب الوضع: في «مولّد» مفيش `password` خالص (السيرفر بيولّد)،
 * وفي «أكتبه بنفسي» الباسورد المكتوب بس. الباسورد بيمشي في جسم POST،
 * وعمره ما بيتبني في رابط.
 */
export function passwordPayload(mode: PasswordMode, typed: string): { password?: string } {
  return mode === 'typed' ? { password: typed } : {};
}
