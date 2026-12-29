/**
 * سجل أنواع العمليات على الكلاينت (المرحلة 2، بند 1 و2).
 *
 * العقد الملزم في `supabase/migrations/0031_phase2_operations.sql`؛ الملفات هنا
 * مرآة الكلاينت: الحمولة بنفس المفاتيح، والكتابة المتفائلة محليًا، وشكل `current`
 * اللي بيرجع مع `review`. `tests/unit/op-contract-parity.test.ts` بيقارن الأنواع
 * ومفاتيح كل نوع بأرقام 0031، فاي انحراف بيرجع أحمر على CI.
 *
 * نوعين من الـ15 مالهاش OpSpec هنا: `register_device` و`rename_device`. دول ما
 * بيطلعوش من البوابة — `admin-ops.ts` هو اللي بيبنيهم لما صف جهاز قديم من كلاينت
 * ما قبل الترقية يتحوّل لعملية.
 */
import type { OpSpec } from './types';
import { ADMIN_SPECS } from './specs-admin';
import { CREATE_SPECS } from './specs-create';
import { PHASE2_SPECS } from './specs-phase2';
import { EDITS_SPECS } from './specs-edits';
import { SALES_SPECS } from './specs-sales';
import { PHASE5_SPECS } from './specs-phase5';
import { PHASE6_SPECS } from './specs-phase6';
import { CUSTOMER_DELETE_SPECS } from './specs-customer-delete';

export const OP_SPECS: OpSpec[] = [
  ...ADMIN_SPECS,
  ...PHASE2_SPECS,
  ...CREATE_SPECS,
  ...SALES_SPECS,
  ...EDITS_SPECS,
  ...PHASE5_SPECS,
  ...PHASE6_SPECS,
  ...CUSTOMER_DELETE_SPECS,
];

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
    // المرحلة 4: التعديل بيكتب الفاتورة وسطورها محليًا، والدفع والدفتر من السيرفر.
    'sales',
    'sale_lines',
    'sale_payments',
    // المرحلة 5: الصفوف اللي بتتكتب محليًا من البوابة، والباقي (مشتريات ودفعات
    // ودفتر) السيرفر بيكتبه — عشان قاعدة الإشارة تفضل في مكان واحد (0062).
    'suppliers',
    'expense_categories',
    'expenses',
    'waste_logs',
    // الأجهزة بتتحول لعملية عند الترقية، ومفيش نوع في البوابة بيولّدها محليًا.
    'devices',
  ]),
);
