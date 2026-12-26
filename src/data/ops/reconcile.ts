/**
 * المصالحة على الجهاز (المرحلة 2، بند 2).
 *
 * القيمة الكاذبة على الجهاز أخطر من رسالة خطأ: لما العملية تترفض، الصف لازم
 * يرجع فورًا للحقيقة، مش يستنى ما المزامنة تنزّل نسخة السيرفر.
 *
 * الترتيب: `current` اللي رجع مع الرد (لو موجود) → `before_json` (لقطة قبل
 * الكتابة) → الصف مالوش لقطة = العملية هي اللي أنشأته، فيتشمح محليًا.
 *
 * كتابات المصالحة بتتكتب على الجداول المتزامنة زي أي كتابة، والـconnector
 * بيسيب صداها لأن العملية نفسها لسه في `pending_ops` — مفيش رفع تاني.
 */
import { opSpec } from './specs';
import type { QueueTx } from '../repos/pending-ops';
import type { OpTx, OpTarget } from './types';
import { safeColumn, safeTable } from './types';
import type { PendingOp } from '../repos/pending-ops';

async function restoreRow(
  tx: OpTx,
  target: OpTarget,
  row: Record<string, unknown>,
  touched: string[] | null,
): Promise<void> {
  if (!safeTable(target.table)) return;
  // الأعمدة اللي العملية كتبتها بس. الباقي ممكن يكون اتغيّر على جهاز تاني بعد
  // اللقطة، والمزامنة مش هتعيد تنزيله، فإرجاعه من اللقطة بيمسح تعديل حقيقي.
  const columns = Object.keys(row).filter(
    (column) => safeColumn(column) && (touched === null || touched.includes(column)),
  );
  if (columns.length === 0) return;
  const assignments = columns.map((column) => `${column} = ?`).join(', ');
  const values = columns.map((column) => {
    const value = row[column];
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === undefined) return null;
    return value as string | number | null;
  });
  await tx.execute(`UPDATE ${target.table} SET ${assignments} WHERE id = ?`, [
    ...values,
    target.id,
  ]);
}

/** بيشيل صف أنشأته العملية نفسها (مفيش لقطة قبله). */
async function dropRow(tx: OpTx, target: OpTarget): Promise<void> {
  if (!safeTable(target.table)) return;
  await tx.execute(`DELETE FROM ${target.table} WHERE id = ?`, [target.id]);
}

/**
 * الصف المحلي لسه على القيمة اللي المرجع بيعبّر عنها؟
 *
 * المرجع هو لقطة السيرفر (`current` / `before_snapshot`) أو حمولة العملية نفسها.
 * `false` = فيه قيمة أحدث نزلت بالمزامنة، فممنوع نكتب فوقها قيمة أقدم
 * (مراجعة ميوز، عالي-2 ومتوسط-جديد-2).
 */
export async function localMatches(
  tx: QueueTx,
  kind: string,
  targets: OpTarget[],
  reference: Record<string, unknown> | null,
): Promise<boolean> {
  if (!reference) return false;
  try {
    if (kind === 'set_prices') {
      const items = Array.isArray(reference.items)
        ? (reference.items as Record<string, unknown>[])
        : [];
      for (const item of items) {
        const id = item.product_id;
        const price = item.price;
        if (typeof id !== 'string' || typeof price !== 'number') continue;
        const row = await tx.getOptional<{ price: number | null }>(
          'SELECT price FROM products WHERE id = ?',
          [id],
        );
        if (row && Number(row.price ?? 0) !== Number(price)) return false;
      }
      return true;
    }
    if (kind === 'set_credit_limit' && 'credit_limit' in reference) {
      const target = targets[0];
      if (!target) return true;
      const row = await tx.getOptional<{ credit_limit: number | null }>(
        'SELECT credit_limit FROM customers WHERE id = ?',
        [target.id],
      );
      if (!row) return true;
      const local = row.credit_limit === null ? null : Number(row.credit_limit);
      const want = reference.credit_limit === null ? null : Number(reference.credit_limit);
      return local === want;
    }
    if (kind === 'edit_sale' || kind === 'void_sale' || kind === 'change_customer') {
      // مقارنة الفاتورة بالمرجع: لو الجهاز بقى على قيم أحدث من اللقطة، ممنوع
      // نكتب فوقها لقطة أقدم (مراجعة ميوز، جولة 2 عالي-8). الافتراضي القديم
      // كان `true` لأنواع التعديل، فالكتابة كانت بتحصل دايمًا.
      const tables = (reference.tables ?? {}) as Record<string, unknown>;
      const sale = Array.isArray(tables.sales)
        ? (tables.sales[0] as Record<string, unknown> | undefined)
        : undefined;
      const target = targets[0];
      // مفيش لقطة فاتورة (بطاقة member_inactive بـbefore_snapshot=null، أو current
      // بلا جداول): مفيش مرجع نقارن بيه، والرجوع بـtrue كان بيكتب before_json
      // فوق قيمة أحدث نزلت بالمزامنة (مراجعة ميوز، جولة 4 عالي-5). الأمان إننا
      // ما نكتبش.
      if (!sale || !target) return false;
      const row = await tx.getOptional<{
        total: number | null;
        paid_cash: number | null;
        on_credit: number | null;
        rev: number | null;
        status: string | null;
        customer_id: string | null;
      }>('SELECT total, paid_cash, on_credit, rev, status, customer_id FROM sales WHERE id = ?', [
        target.id,
      ]);
      if (!row) return true;
      // المقارنة على كل اللي اللقطة بترجّعه: الفلوس والحالة والعميل و`rev`.
      // مقارنة الفلوس لوحدها كانت بتخلي إلغاء اتزامن يترجع لـfinal محليًا،
      // وتبديل سطر بنفس الإجمالي يترجع فوق قيمة أحدث (جولة 3 عالي-8).
      if (
        Number(row.total ?? -1) !== Number(sale.total ?? -2) ||
        Number(row.paid_cash ?? -1) !== Number(sale.paid_cash ?? -2) ||
        Number(row.on_credit ?? -1) !== Number(sale.on_credit ?? -2)
      ) {
        return false;
      }
      if ('rev' in sale && Number(row.rev ?? -1) !== Number(sale.rev ?? -2)) return false;
      // null وغياب المفتاح بيتقروا نفس الحاجة: فاتورة بلا عميل كانت بتفشل
      // المقارنة دايمًا ('' مقابل '?') فمصالحة رفضها بتتخطى (مراجعة ميوز،
      // جولة 4 متوسط).
      const same = (left: unknown, right: unknown) =>
        (left ?? '') === (right ?? '') || String(left ?? '') === String(right ?? '');
      if ('status' in sale && !same(row.status, sale.status)) return false;
      if ('customer_id' in sale && !same(row.customer_id, sale.customer_id)) return false;
      return true;
    }
    if (kind === 'void_collection' || kind === 'forgive_customer_debt') {
      // بطاقات الدفتر كمان مالهاش مرجع = ممنوع نكتب (نفس قاعدة عالي-5). قبل
      // كده كانوا بيقعوا على `return true` العام (مراجعة ميوز، جولة 6 عالي-4).
      const tables = (reference.tables ?? {}) as Record<string, unknown>;
      const rows = tables.customer_ledger;
      const target = targets[0];
      if (!Array.isArray(rows) || !target) return false;
      const want = rows.find((row) => (row as Record<string, unknown> | null)?.id === target.id) as
        Record<string, unknown> | undefined;
      if (!want) return false;
      const row = await tx.getOptional<{ amount: number | null }>(
        'SELECT amount FROM customer_ledger WHERE id = ?',
        [target.id],
      );
      if (!row) return true;
      return Number(row.amount ?? 0) === Number(want.amount ?? 0);
    }
    return true;
  } catch {
    // مش عارفين: الأمان إننا ما نكتبش فوق الصف المحلي.
    return false;
  }
}

/**
 * بيرجّع الصفوف لحالتها الحقيقية: `current` من السيرفر الأول، وبعده لقطة
 * `before_json`. بيرجّع عدد الصفوف اللي اترجعت (للاختبار والتشخيص).
 */
export async function reconcileOp(
  tx: OpTx,
  op: PendingOp,
  current: Record<string, unknown> | null,
): Promise<number> {
  const spec = opSpec(op.kind);
  const touched = spec?.touched?.(op.payload) ?? null;
  let restored = 0;

  // 1) `current` لو النوع بيعرف يقراه (أسعار/حد دين).
  if (current && spec?.restoreCurrent) {
    await spec.restoreCurrent(tx, current, op.targets);
    restored += op.targets.length;
    return restored;
  }

  // 2) لقطة قبل الكتابة، أو شيل الصف لو العملية أنشأته.
  for (const target of op.targets) {
    // جدول من غير لقطة = عملية اتحوّلت من كلاينت قديم؛ مفيش حقيقة نرجع لها.
    if (!(target.table in op.before)) continue;
    const snapshot = op.before[target.table]?.find((row) => row.id === target.id) ?? null;
    if (snapshot) {
      await restoreRow(tx, target, snapshot, touched);
      restored += 1;
      continue;
    }
    await dropRow(tx, target);
    restored += 1;
  }
  return restored;
}
