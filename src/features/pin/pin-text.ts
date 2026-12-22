/** نص مشكلة الـPIN من كود المشكلة — النص نفسه في i18n. */
import type { Messages } from '../../i18n/ar';
import type { PinProblem } from '../../domain/pin';

const PROBLEM_KEYS: Record<PinProblem, keyof Messages> = {
  empty: 'pinEmpty',
  too_short: 'pinTooShort',
  too_long: 'pinTooLong',
  not_digits: 'pinNotDigits',
};

export function pinProblemKey(reason: PinProblem): keyof Messages {
  return PROBLEM_KEYS[reason] ?? 'pinEmpty';
}
