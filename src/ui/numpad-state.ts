/**
 * حالة لوحة الأرقام (المرحلة 3، بند 6) — نقي، من غير React.
 *
 * قاعدة واحدة: الأرقام اللي بتتكتب بتفضل نص، والتحويل لكمية/مبلغ بيحصل في
 * الدومين (`parseQtyInput` و`parseMoneyInput`). ده اللي بيخلي «1.25» كيلو
 * و«125» جنيه حالات مختلفة من نفس المفاتيح.
 */

export type NumpadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | 'back'
  | 'clear';

export interface NumpadState {
  text: string;
}

export const EMPTY_NUMPAD: NumpadState = { text: '' };

/** أقصى طول: ٧ خانات كفاية لأي وزن (١٠٠ كجم) وأي مبلغ (٩٩٩٩ جنيه). */
const MAX_LENGTH = 7;

/**
 * ضغطة مفتاح. الفاصلة العشرية واحدة بس، ومفيش صفر بادئ («05» تبقى «5»)،
 * والمسح بيرجّع الحالة الفاضية.
 */
export function press(state: NumpadState, key: NumpadKey): NumpadState {
  if (key === 'clear') return EMPTY_NUMPAD;
  if (key === 'back') return { text: state.text.slice(0, -1) };
  if (key === '.') {
    if (state.text.includes('.')) return state;
    return { text: state.text === '' ? '0.' : `${state.text}.` };
  }
  if (state.text.length >= MAX_LENGTH) return state;
  const next = state.text === '0' && key !== '.' ? key : `${state.text}${key}`;
  return { text: next };
}

/** نص العرض: فاضي = «0» بدل خانة بيضا. */
export function displayText(state: NumpadState): string {
  return state.text === '' ? '0' : state.text;
}

/** المسح بعد الإضافة: الشاشة بتبدأ من جديد لكل سطر. */
export function reset(): NumpadState {
  return EMPTY_NUMPAD;
}
