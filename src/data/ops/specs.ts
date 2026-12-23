/**
 * مواصفات أنواع العمليات على الكلاينت (المرحلة 2، بند 1 و2).
 *
 * كل نوع هنا مبني على نفس عقد 0031: نفس المفاتيح بالحرف، ونفس حدود الحمولة.
 * التحقق الحقيقي على السيرفر (`validate_operation`)؛ اللي هنا بيمنع رحلة رايحة
 * جاية بحمولة غلط، وبيرسم القيمة المتفائلة على الجهاز.
 *
 * الأنواع اللي السيرفر بيولّد لها `id` بنفسه (إنشاء صنف/عميل، ترتيب، رصيد
 * افتتاحي) مالها صفوف محلية: مفيش كتابة متفائلة، والصف بيوصل بالمزامنة.
 */
import type { OpSpec, OpTarget, OpTx, OpValues } from './types';
import { safeColumn } from './types';

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** UPDATE لصف واحد بأعمدة معروفة، أو null لو الصف مش موجود. */
async function updateRow(
  tx: OpTx,
  table: string,
  id: string,
  columns: Record<string, unknown>,
): Promise<boolean> {
  const names = Object.keys(columns).filter(safeColumn);
  if (names.length === 0) return false;
  const assignments = names.map((name) => `${name} = ?`).join(', ');
  const values = names.map((name) => columns[name] as string | number | null);
  await tx.execute(`UPDATE ${table} SET ${assignments} WHERE id = ?`, [...values, id]);
  return true;
}

function idsOf(targets: OpTarget[], table: string): string[] {
  return targets.filter((target) => target.table === table).map((target) => target.id);
}

const setCashierPermission: OpSpec = {
  kind: 'set_cashier_permission',
  tables: ['cashier_permissions'],
  payload: (values) => {
    const action = text(values.action);
    const allowed = bool(values.allowed);
    if (!action || allowed === null) return null;
    return { action, allowed };
  },
  targets: async (tx, values) => {
    const row = await tx.getOptional<{ id: string }>(
      'SELECT id FROM cashier_permissions WHERE action = ? LIMIT 1',
      [values.action],
    );
    return row ? [{ table: 'cashier_permissions', id: row.id }] : [];
  },
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        allowed: values.allowed === true ? 1 : 0,
        updated_at: new Date().toISOString(),
      });
    }
  },
};

const setMemberLogAccess: OpSpec = {
  kind: 'set_member_log_access',
  tables: ['shop_members'],
  payload: (values) => {
    const memberId = text(values.member_id);
    const allowed = bool(values.allowed);
    if (!memberId || allowed === null) return null;
    return { member_id: memberId, allowed };
  },
  targets: async (_tx, values) => [{ table: 'shop_members', id: String(values.member_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { can_view_all_logs: values.allowed === true ? 1 : 0 });
    }
  },
};

const updateSetting: OpSpec = {
  kind: 'update_setting',
  tables: ['settings'],
  payload: (values) => {
    const key = text(values.key);
    const value = values.value;
    if (!key || !value || typeof value !== 'object' || Array.isArray(value)) return null;
    return { key, value };
  },
  targets: async (tx, values) => {
    const row = await tx.getOptional<{ id: string }>('SELECT id FROM settings WHERE key = ? LIMIT 1', [
      values.key,
    ]);
    return row ? [{ table: 'settings', id: row.id }] : [];
  },
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { value: JSON.stringify(values.value) });
    }
  },
};

/** دفعة أسعار: عملية واحدة، RPC واحد، والدفعة كلها بتنجح أو ترجع كلها. */
const setPrices: OpSpec = {
  kind: 'set_prices',
  tables: ['products'],
  payload: (values) => {
    const items = Array.isArray(values.items) ? values.items : null;
    if (!items || items.length === 0 || items.length > 200) return null;
    const shaped: { product_id: string; price: number; base_price: number | null }[] = [];
    for (const item of items) {
      const row = (item ?? {}) as Record<string, unknown>;
      const productId = text(row.product_id);
      const price = num(row.price);
      if (!productId || price === null) return null;
      shaped.push({ product_id: productId, price, base_price: num(row.base_price) });
    }
    return { items: shaped };
  },
  targets: async (_tx, values) =>
    (values.items as { product_id: string }[]).map((item) => ({
      table: 'products',
      id: item.product_id,
    })),
  apply: async (tx, values, targets) => {
    const prices = new Map(
      (values.items as { product_id: string; price: number }[]).map((item) => [
        item.product_id,
        item.price,
      ]),
    );
    for (const target of idsOf(targets, 'products')) {
      const price = prices.get(target);
      if (price === undefined) continue;
      await updateRow(tx, 'products', target, { price });
    }
  },
  restoreCurrent: async (tx, current, targets) => {
    const items = Array.isArray(current.items) ? (current.items as Record<string, unknown>[]) : [];
    const prices = new Map(items.map((item) => [text(item.product_id), num(item.price)]));
    for (const target of idsOf(targets, 'products')) {
      const price = prices.get(target);
      if (price === null || price === undefined) continue;
      await updateRow(tx, 'products', target, { price });
    }
  },
};

const setCreditLimit: OpSpec = {
  kind: 'set_credit_limit',
  tables: ['customers'],
  payload: (values) => {
    const customerId = text(values.customer_id);
    if (!customerId) return null;
    // المفتاحين إلزاميين صراحةً: غياب أي واحد = bad_payload على السيرفر.
    if (!('credit_limit' in values) || !('base_credit_limit' in values)) return null;
    const limit = values.credit_limit;
    const base = values.base_credit_limit;
    const okLimit = limit === null || num(limit) !== null;
    const okBase = base === null || num(base) !== null;
    if (!okLimit || !okBase) return null;
    return { customer_id: customerId, credit_limit: limit, base_credit_limit: base };
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        credit_limit: values.credit_limit === null ? null : Number(values.credit_limit),
      });
    }
  },
  restoreCurrent: async (tx, current, targets) => {
    const limit = 'credit_limit' in current ? current.credit_limit : undefined;
    if (limit === undefined) return;
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        credit_limit: limit === null ? null : Number(limit),
      });
    }
  },
};

/** تعديل صنف: أي مجموعة من (اسم/وحدة/ترتيب)، والوحدة بتتقفل على السيرفر لو اتباع. */
const updateProduct: OpSpec = {
  kind: 'update_product',
  tables: ['products'],
  payload: (values) => {
    const productId = text(values.product_id);
    if (!productId) return null;
    const payload: Record<string, unknown> = { product_id: productId };
    if (text(values.name) !== null) payload.name = values.name;
    if (text(values.unit) !== null) payload.unit = values.unit;
    if (num(values.sort) !== null) payload.sort = values.sort;
    if (Object.keys(payload).length === 1) return null;
    return payload;
  },
  targets: async (_tx, values) => [{ table: 'products', id: String(values.product_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    if (text(values.name) !== null) columns.name = values.name;
    if (text(values.unit) !== null) columns.unit = values.unit;
    if (num(values.sort) !== null) columns.sort = values.sort;
    for (const target of targets) await updateRow(tx, target.table, target.id, columns);
  },
};

const setProductActive: OpSpec = {
  kind: 'set_product_active',
  tables: ['products'],
  payload: (values) => {
    const productId = text(values.product_id);
    const active = bool(values.active);
    if (!productId || active === null) return null;
    return { product_id: productId, active };
  },
  targets: async (_tx, values) => [{ table: 'products', id: String(values.product_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

/** تعديل عميل: الغايب = سيبه، و`null` الصريح = امسح القيمة (بند 1). */
const updateCustomer: OpSpec = {
  kind: 'update_customer',
  tables: ['customers'],
  payload: (values) => {
    const customerId = text(values.customer_id);
    if (!customerId) return null;
    const payload: Record<string, unknown> = { customer_id: customerId };
    for (const key of ['name', 'phone', 'note']) {
      if (key in values) payload[key] = values[key];
    }
    if (Object.keys(payload).length === 1) return null;
    return payload;
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'note']) {
      if (key in values) columns[key] = values[key];
    }
    for (const target of targets) await updateRow(tx, target.table, target.id, columns);
  },
};

const setCustomerActive: OpSpec = {
  kind: 'set_customer_active',
  tables: ['customers'],
  payload: (values) => {
    const customerId = text(values.customer_id);
    const active = bool(values.active);
    if (!customerId || active === null) return null;
    return { customer_id: customerId, active };
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

/** حمولة بس: السيرفر بيولّد `id`، فمفيش صف محلي يتكتب قبل المزامنة. */
function payloadOnly(kind: string, keys: string[], required: string[]): OpSpec {
  return {
    kind,
    tables: [],
    payload: (values: OpValues) => {
      for (const key of required) if (!(key in values)) return null;
      const payload: Record<string, unknown> = {};
      for (const key of keys) if (key in values) payload[key] = values[key];
      return Object.keys(payload).length > 0 ? payload : null;
    },
    targets: async () => [],
    apply: async () => undefined,
  };
}

export const OP_SPECS: OpSpec[] = [
  setCashierPermission,
  setMemberLogAccess,
  updateSetting,
  setPrices,
  setCreditLimit,
  updateProduct,
  setProductActive,
  updateCustomer,
  setCustomerActive,
  payloadOnly('create_product', ['name', 'unit', 'price', 'sort'], ['name', 'unit']),
  payloadOnly('create_customer', ['name', 'phone', 'note'], ['name']),
  payloadOnly('reorder_products', ['items'], ['items']),
  payloadOnly('record_opening_balance', ['customer_id', 'amount', 'business_date', 'note'], [
    'customer_id',
    'amount',
  ]),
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
    // الأجهزة بتتحول لعملية عند الترقية، ومفيش نوع في البوابة بيولّدها محليًا.
    'devices',
  ]),
);
