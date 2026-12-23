/**
 * سجل أنواع العمليات على الكلاينت (المرحلة 2، بند 1 و2).
 *
 * العقد الملزم في `supabase/migrations/0031_phase2_operations.sql`؛ الملفات هنا
 * مرآة الكلاينت: الحمولة بنفس المفاتيح، والكتابة المتفائلة محليًا، وشكل `current`
 * اللي بيرجع مع `review`.
 */
import type { OpSpec } from './types';
import { ADMIN_SPECS } from './specs-admin';
import { PHASE2_SPECS } from './specs-phase2';

export const OP_SPECS: OpSpec[] = [...ADMIN_SPECS, ...PHASE2_SPECS];

const BY_KIND = new Map(OP_SPECS.map((spec) => [spec.kind, spec]));

export function opSpec(kind: string): OpSpec | null {
  return BY_KIND.get(kind) ?? null;
}

/** كل الجداول اللي البوابة بتكتبها — الـconnector بيسيب صداها ومش بيرفعها. */
export const GATE_TABLES = new Set(
  OP_SPECS.flatMap((spec) => spec.tables).concat([
    'products',
    'customers',
    'customer_ledger',
    // الأجهزة بتتحول لعملية عند الترقية، ومفيش نوع في البوابة بيولّدها محليًا.
    'devices',
  ]),
);
