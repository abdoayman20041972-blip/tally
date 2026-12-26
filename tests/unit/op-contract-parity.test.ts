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
/** عقد العمليات موزّع على تلات ترحيلات: 0031 (الأنواع الخمسة عشر) و0033 (الإلغاء) و0076 (المرحلة 4). */
const CONTRACT_FILES = [
  '0031_phase2_operations.sql',
  '0033_cancel_opening_balance.sql',
  '0076_phase4_edit_contract.sql',
];
const sql = CONTRACT_FILES.map((file) =>
  fs.readFileSync(path.resolve('supabase/migrations', file), 'utf8'),
).join('\n');

/** أنواع `apply_operation` من `p_kind not in (...)` في `validate_operation`. */
function serverKinds(): string[] {
  const block = sql.match(/p_kind not in \(([\s\S]*?)\)\s*then/);
  return [...(block?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((match) => match[1] as string);
}

/** مفاتيح الحمولة لكل نوع من `when '<kind>' then array[...]`. */
function serverKeys(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const match of sql.matchAll(/when '([a-z_]+)' then array\[([^\]]*)\]/g)) {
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
  // المرحلة 4 (0076).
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
  void_collection: { entryId: 'l1', deviceCode: 'A1', reason: null, dependsOn: [] },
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
  set_cashier_permission: { action: 'daily_prices', allowed: true },
  set_member_log_access: { member_id: 'm1', allowed: false },
  update_setting: { key: 'shop_name', value: { text: 'المحل' } },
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

const i18nSource = ['ar.ts', 'ar-phase1.ts', 'ar-phase2.ts', 'ar-phase4.ts']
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

  it('0031 بتقبل 15 نوع في قايمة `validate_operation`، والعقد كله 21', () => {
    expect(whitelist).toHaveLength(15);
    expect(kinds).toHaveLength(21);
    expect(keys.size).toBe(21);
    // النوع الجديد مالوش مسار في `validate_operation` (بيتحقق في 0033)، فقايمة
    // 0031 لازم تفضل 15 ومتكونش فيه لخبطة بين الملفين.
    expect(whitelist).not.toContain('cancel_opening_balance');
  });

  it('أنواع المرآة = أنواع العقد', () => {
    const mirror = [...OP_SPECS.map((spec) => spec.kind), 'register_device', 'rename_device'];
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
