/**
 * سجل أنواع المرحلة 5 (18 نوعًا) — الموردين والمشتريات والدفعات والمصروفات والهالك.
 *
 * الملف ده مجرد تجميع: الأنواع نفسها في `specs-phase5-money.ts` و
 * `specs-phase5-expenses.ts` (قاعدة الـ300 سطر)، والمساعدات في
 * `specs-phase5-support.ts`. العقد الملزم في `supabase/migrations/0058`–`0060`،
 * و`tests/unit/op-contract-parity.test.ts` بيقارن الأنواع ومفاتيحها بالملفات دي.
 */
import type { OpSpec } from './types';
import { BASE_REV_MAX } from './limits';
import { PHASE5_EXPENSES_SPECS } from './specs-phase5-expenses';
import { PHASE5_MONEY_SPECS } from './specs-phase5-money';
import { PHASE5_PAYMENT_SPECS } from './specs-phase5-payments';

/** سقف `base_rev` على الكلاينت — نفس حد `is_valid_piastres(base_rev, 0, 100000000)`. */
export const BASE_REV_LIMIT = BASE_REV_MAX;

export const PHASE5_SPECS: OpSpec[] = [
  ...PHASE5_MONEY_SPECS,
  ...PHASE5_PAYMENT_SPECS,
  ...PHASE5_EXPENSES_SPECS,
];
