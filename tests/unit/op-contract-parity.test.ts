import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildAdminPayload, REJECTION_KEYS } from '../../src/data/admin-ops';
import { OP_SPECS } from '../../src/data/ops/specs';
import * as limits from '../../src/data/ops/limits';

/**
 * مطابقة مرآة الكلاينت لعقد 0031 (المرحلة 2، بند 1).
 *
 * السيرفر هو الملزم: `validate_operation` بتقبل 15 نوع، ولكل نوع مفاتيح مغلقة
 * (أي مفتاح زيادة = `bad_payload`). الملف ده بيقرا الـmigration نفسها ويقارنها
 * بالمرآة (`src/data/ops/`)، فأي نوع أو مفتاح بيتغيّر في ناحية لوحده بيرجع أحمر
 * هنا بدل ما يظهر على الجهاز كرفض من السيرفر بعد ما القيمة المتفائلة اتكتبت.
 */
/** عقد العمليات موزّع على ترحيلين: 0031 (الأنواع الخمسة عشر) و0033 (الإلغاء). */
const CONTRACT_FILES = [
  '0031_phase2_operations.sql',
  '0033_cancel_opening_balance.sql',
  '0058_phase5_validate_core.sql',
  '0059_phase5_validate_money_operation.sql',
  '0060_phase5_validate_expenses_operation.sql',
  '0076_phase4_edit_contract.sql',
  '0070_phase6_reports.sql',
  '0092_customer_delete.sql',
];
const sql = CONTRACT_FILES.map((file) =>
  fs.readFileSync(path.resolve('supabase/migrations', file), 'utf8'),
).join('\n');

/** أنواع `apply_operation` من `p_kind not in (...)` في `validate_operation`. */
function serverKinds(): string[] {
  // كل ترحيل بيعيد تعريف `validate_operation` كاملة، فالنسخة السارية هي
  // الأخيرة (0070 بيعيد تعريفها كمان)، فبناخد آخر بلوك فيه `record_opening_balance`.
  const blocks = [...sql.matchAll(/p_kind not in \(([\s\S]*?)\)\s*then/g)];
  const candidates = blocks.filter((match) => (match[1] ?? '').includes('record_opening_balance'));
  const block = candidates[candidates.length - 1];
  return [...(block?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((match) => match[1] as string);
}

/**
 * أنواع المرحلة 5 من `phase5_kinds()` — قايمة واحدة بيقراها التحقق والتنفيذ
 * والموزّع، فالاختبار بيقراها من مكانها بدل ما يعدّدها تاني.
 */
function phase5Kinds(): string[] {
  const block = sql.match(/function public\.phase5_kinds\(\)[\s\S]*?array\[([\s\S]*?)\];/);
  return [...(block?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((match) => match[1] as string);
}

/** مفاتيح الحمولة لكل نوع من `when '<kind>' then array[...]`. */
function serverKeys(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  // `then` و`array[` ممكن يكونوا على سطرين (الأنواع اللي مفاتيحها طويلة).
  for (const match of sql.matchAll(/when '([a-z_]+)' then\s+array\[([^\]]*)\]/g)) {
    const keys = [...(match[2] as string).matchAll(/'([a-z_]+)'/g)].map((key) => key[1] as string);
    map.set(match[1] as string, keys);
  }
  return map;
}

/** قيم كاملة لكل نوع: كل مفتاح اختياري موجود، فالمقارنة بتشوف كل المفاتيح. */
const SAMPLES: Record<string, Record<string, unknown>> = {
  create_product: { name: 'شاي', unit: 'kg', price: 5000, sort: 1 },
  update_product: { product_id: 'p1', name: 'شاي', unit: 'kg', sort: 1 },
  set_product_active: { product_id: 'p1', active: true },
  reorder_products: { items: [{ product_id: 'p1', sort: 2 }] },
  set_prices: { items: [{ product_id: 'p1', price: 13000, base_price: 0 }] },
  create_customer: { name: 'أحمد', phone: '01000000000', note: 'ملاحظة' },
  update_customer: { customer_id: 'c1', name: 'أحمد', phone: null, note: null },
  set_customer_active: { customer_id: 'c1', active: false },
  set_credit_limit: { customer_id: 'c1', credit_limit: null, base_credit_limit: 0 },
  record_opening_balance: {
    customer_id: 'c1',
    amount: -50000,
    business_date: '2026-12-24',
    note: 'رصيد افتتاحي',
  },
  cancel_opening_balance: { customer_id: 'c1', ledger_id: 'l1' },
  // حذف عميل بلا حركة (0092).
  delete_customer: { customer_id: 'c1' },
  // المرحلة 4 (0076).
  void_collection: { entryId: 'l1', deviceCode: 'A1', reason: null, dependsOn: [] },
  edit_sale: {
    saleId: 's1',
    deviceCode: 'A1',
    baseRev: 0,
    baseSnapshot: {
      rev: 0,
      total: 10000,
      paid_cash: 0,
      on_credit: 10000,
      customer_id: 'c1',
      lines_digest: 'x',
    },
    lines: [
      {
        lineId: 'l1',
        productId: 'p1',
        qty: 1000,
        unit: 'kg',
        price: 10000,
        originalPrice: 10000,
        removed: false,
      },
    ],
    total: 10000,
    customerId: 'c1',
    paidCash: 0,
    onCredit: 10000,
    settle: 'credit',
    refundAmount: 0,
    reason: null,
    dependsOn: [],
  },
  void_sale: {
    saleId: 's1',
    deviceCode: 'A1',
    baseRev: 0,
    baseSnapshot: {
      rev: 0,
      total: 10000,
      paid_cash: 0,
      on_credit: 10000,
      customer_id: 'c1',
      lines_digest: 'x',
    },
    settle: 'credit',
    refundAmount: 0,
    reason: null,
    dependsOn: [],
  },
  change_customer: {
    saleId: 's1',
    deviceCode: 'A1',
    baseRev: 0,
    baseSnapshot: {
      rev: 0,
      total: 10000,
      paid_cash: 0,
      on_credit: 10000,
      customer_id: 'c1',
      lines_digest: 'x',
    },
    customerId: 'c2',
    settle: 'credit',
    refundAmount: 0,
    reason: null,
    dependsOn: [],
  },
  forgive_customer_debt: {
    customerId: 'c1',
    amount: 2000,
    reason: 'خطأ في الحساب',
    deviceCode: 'A1',
    dependsOn: [],
  },
  // المرحلة 6 (0070): الجرد وإقرار الافتتاح.
  record_stock_count: {
    stock_count_id: '11111111-1111-4111-8111-111111111111',
    target_month: '2026-01',
    counted_at: '2026-01-31T18:00:00.000Z',
    live_heads: 12,
    live_grams: 24000,
    live_value: 30000,
    count_digest: 'a'.repeat(64),
    lines: [{ product_id: 'p1', qty: 3, value: 500 }],
    note: null,
    supersedes_id: null,
  },
  set_opening_zero_ack: { month: '2026-01', supersedes_id: null },
  set_cashier_permission: { action: 'daily_prices', allowed: true },
  set_member_log_access: { member_id: 'm1', allowed: false },
  update_setting: { key: 'shop_name', value: { text: 'المحل' } },
  // المرحلة 5 (عقد 0058–0060). كل مفتاح في العقد بيتبعت، والقيمة null = مفيش.
  create_supplier: {
    supplier_id: '11111111-1111-4111-8111-111111111111',
    name: 'مورد الفراخ',
    phone: null,
    note: null,
  },
  update_supplier: {
    supplier_id: '11111111-1111-4111-8111-111111111111',
    base_rev: 0,
    name: 'مورد الفراخ',
    phone: null,
    note: null,
  },
  set_supplier_active: {
    supplier_id: '11111111-1111-4111-8111-111111111111',
    base_rev: 0,
    active: false,
  },
  record_purchase: {
    purchase_id: '22222222-2222-4222-8222-222222222222',
    supplier_id: '11111111-1111-4111-8111-111111111111',
    business_date: '2026-12-24',
    heads: 10,
    net_grams: 15000,
    price_per_kg: 11000,
    total: 165000,
    paid: 0,
    payment_id: null,
    note: null,
  },
  edit_purchase: {
    purchase_id: '22222222-2222-4222-8222-222222222222',
    base_rev: 0,
    supplier_id: null,
    heads: null,
    net_grams: null,
    price_per_kg: null,
    total: null,
    settle: null,
    refund_amount: null,
    reason: null,
  },
  void_purchase: {
    purchase_id: '22222222-2222-4222-8222-222222222222',
    base_rev: 0,
    settle: 'refund',
    refund_amount: null,
    reason: null,
  },
  record_supplier_payment: {
    payment_id: '33333333-3333-4333-8333-333333333333',
    supplier_id: '11111111-1111-4111-8111-111111111111',
    purchase_id: null,
    amount: 50000,
    business_date: '2026-12-24',
    note: null,
  },
  edit_supplier_payment: {
    payment_id: '33333333-3333-4333-8333-333333333333',
    base_rev: 0,
    amount: 40000,
    reason: null,
  },
  void_supplier_payment: {
    payment_id: '33333333-3333-4333-8333-333333333333',
    base_rev: 0,
    reason: null,
  },
  adjust_supplier_debt: {
    supplier_id: '11111111-1111-4111-8111-111111111111',
    amount: -5000,
    reason: 'خصم على الرصيد',
    business_date: '2026-12-24',
  },
  record_supplier_opening_balance: {
    entry_id: '44444444-4444-4444-8444-444444444444',
    supplier_id: '11111111-1111-4111-8111-111111111111',
    amount: 100000,
    business_date: '2026-12-24',
    note: null,
  },
  record_expense: {
    expense_id: '55555555-5555-4555-8555-555555555555',
    category_id: '66666666-6666-4666-8666-666666666666',
    amount: 30000,
    business_date: '2026-12-24',
    note: null,
  },
  edit_expense: {
    expense_id: '55555555-5555-4555-8555-555555555555',
    base_rev: 0,
    category_id: null,
    amount: null,
    business_date: null,
    note: null,
    reason: null,
  },
  void_expense: {
    expense_id: '55555555-5555-4555-8555-555555555555',
    base_rev: 0,
    reason: null,
  },
  create_expense_category: {
    category_id: '66666666-6666-4666-8666-666666666666',
    name: 'كهرباء',
  },
  set_expense_category_active: {
    category_id: '66666666-6666-4666-8666-666666666666',
    base_rev: 0,
    active: false,
  },
  record_waste: {
    waste_id: '77777777-7777-4777-8777-777777777777',
    product_id: '88888888-8888-4888-8888-888888888888',
    qty: 1000,
    unit: 'kg',
    note: null,
  },
  correct_waste: {
    waste_id: '77777777-7777-4777-8777-777777777778',
    base_rev: 0,
    correction_of: '77777777-7777-4777-8777-777777777777',
    qty: 500,
    unit: 'kg',
    note: null,
  },
};

/** المفاتيح اللي الكلاينت بيبعتها للنوع ده (بدون `op_id`/`kind`/`performed_at`). */
function clientKeys(kind: string): string[] {
  const spec = OP_SPECS.find((entry) => entry.kind === kind);
  if (spec) {
    const payload = spec.payload(SAMPLES[kind] ?? {});
    if (!payload) throw new Error(`sample rejected by mirror: ${kind}`);
    return Object.keys(payload);
  }
  // نوعي الأجهزة مالهاش OpSpec: `admin-ops.ts` بيبنيهم من صف قديم.
  const built = buildAdminPayload(
    {
      table: 'devices',
      id: 'd1',
      op: kind === 'register_device' ? 'PUT' : 'PATCH',
      opData: { code: 'A1', name: 'جهاز المحل' },
    },
    'op-1',
    '2026-12-24T00:00:00.000Z',
  );
  if (!built) throw new Error(`admin-ops rejected: ${kind}`);
  return Object.keys(built).filter((key) => !['op_id', 'kind', 'performed_at'].includes(key));
}

// نصوص كل مرحلة في ملفها (`ar-phase3.ts`، `ar-phase5.ts`) وبتتدمج في `ar`
// زي الباقي — رفض البيع والتحصيل والمشتريات لازم يتقاس من نفس المصدر.
const i18nSource = [
  'ar.ts',
  'ar-phase1.ts',
  'ar-phase2.ts',
  'ar-phase3.ts',
  'ar-phase4.ts',
  'ar-phase5.ts',
  'ar-phase6.ts',
  'ar-customers.ts',
]
  .map((file) => fs.readFileSync(path.resolve('src/i18n', file), 'utf8'))
  .join('\n');

function definitions(key: string): number {
  return [...i18nSource.matchAll(new RegExp(`^\\s*${key}:`, 'gm'))].length;
}

describe('مرآة عقد 0031 + 0033', () => {
  // المصدر هو خرايط المفاتيح: كل نوع مقبول ليه `when '<kind>' then array[...]`
  // في ملف من ملفات العقد، فالنوع الجديد في 0033 بيدخل من غير ما نعدّل 0031.
  const keys = serverKeys();
  const kinds = [...keys.keys()];
  const whitelist = [...new Set(serverKinds())];
  const phase5 = phase5Kinds();

  it('0031 بتقبل 17 نوع (15 + نوعين المرحلة 6)، والمرحلة 5 بتضيف 18، والعقد كله مع المرحلة 4', () => {
    expect(whitelist).toHaveLength(17);
    expect(phase5).toHaveLength(18);
    expect(kinds).toHaveLength(42);
    expect(keys.size).toBe(42);
    // النوع الجديد مالوش مسار في `validate_operation` (بيتحقق في 0033)، فقايمة
    // 0031 لازم تفضل 15 ومتكونش فيه لخبطة بين الملفين.
    expect(whitelist).not.toContain('cancel_opening_balance');
  });

  it('أنواع المرآة = أنواع العقد', () => {
    // المرآة اتوسّعت في المرحلة ٣ (0048)؛ الملف ده بيقارن عقد 0031 + 0033 بس،
    // فبناخد من المرآة الأنواع اللي العقد ده بيعرفها ونسيب الباقي لملف المرحلة ٣.
    const mirror = [
      ...OP_SPECS.map((spec) => spec.kind),
      'register_device',
      'rename_device',
    ].filter((kind) => kinds.includes(kind));
    expect(mirror.sort()).toEqual([...kinds].sort());
  });

  it('مفاتيح حمولة كل نوع مطابقة لمفاتيح 0031', () => {
    const mismatches: string[] = [];
    for (const kind of kinds) {
      const expected = [...(keys.get(kind) ?? []), 'op_id', 'kind', 'performed_at'].sort();
      const actual = [...clientKeys(kind), 'op_id', 'kind', 'performed_at'].sort();
      if (JSON.stringify(actual) !== JSON.stringify(expected)) {
        mismatches.push(`${kind}: ${actual.join(',')} != ${expected.join(',')}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('الحدود في limits.ts هي أرقام 0031', () => {
    const numbers = [
      limits.PAYLOAD_MAX_BYTES,
      limits.NAME_MAX,
      limits.NOTE_MAX,
      limits.PHONE_MAX,
      limits.PRICE_MAX,
      limits.SORT_MAX,
      limits.BATCH_MAX,
      limits.CREDIT_LIMIT_MAX,
      limits.OPENING_BALANCE_MAX,
      limits.DEVICE_NAME_MAX,
      limits.AMOUNT_MAX,
      limits.HEADS_MAX,
      limits.GRAMS_MAX,
      limits.PRICE_PER_KG_MAX,
      limits.QTY_MAX,
    ];
    const missing = numbers.filter((value) => !sql.includes(String(value)));
    expect(missing).toEqual([]);
    const units = limits.UNITS.filter((unit) => !sql.includes(`'${unit}'`));
    expect(units).toEqual([]);
  });

  it('أكواد الرفض موجودة في العقد وليها نص عربي واحد', () => {
    const codes = [
      'bad_price',
      'price_conflict',
      'unit_locked',
      'bad_payload',
      'credit_limit_not_allowed',
      'permission_denied',
      'credit_limit_conflict',
      'opening_balance_exists',
      // إلغاء الرصيد الافتتاحي (0033).
      'opening_balance_missing',
      'opening_balance_has_entries',
      // حذف عميل بلا حركة (0092).
      'customer_has_activity',
      'customer_not_found',
      // المرحلة 5 (0059/0060).
      'bad_amount',
      'bad_qty',
      'bad_unit',
      'bad_settle',
      'not_found',
      'not_owner_row',
      'rev_conflict',
      'already_voided',
      'opening_exists',
      'duplicate_payment',
      'duplicate_name',
      'category_inactive',
      'over_correction',
      // أكواد اتضافت بعد أول كتابة للقايمة (جولة الفحص الخارجي، منخفض-14).
      'refund_over_cap',
      'supplier_mismatch',
      'not_reversible',
      'supplier_inactive',
      'purchase_voided',
      'reason_required',
      'product_inactive',
    ];
    const problems: string[] = [];
    for (const code of codes) {
      if (!sql.includes(`'${code}'`)) problems.push(`${code}: مش في 0031`);
      const key = REJECTION_KEYS[code];
      if (!key) {
        problems.push(`${code}: مفيش مفتاح في REJECTION_KEYS`);
        continue;
      }
      const count = definitions(key);
      if (count !== 1) problems.push(`${code} → ${key}: ${count} تعريف`);
    }
    expect(problems).toEqual([]);
  });

  it('حالات المصالحة من الطابور ليها نص عربي واحد', () => {
    const counts = ['opPendingApproval', 'opPendingApprovalHint', 'opRevertedHint'].map((key) =>
      definitions(key),
    );
    expect(counts).toEqual([1, 1, 1]);
  });

  it('كل كود رفض في REJECTION_KEYS ليه نص عربي واحد', () => {
    const problems = Object.values(REJECTION_KEYS).filter((key) => definitions(key) !== 1);
    expect(problems).toEqual([]);
  });
});
