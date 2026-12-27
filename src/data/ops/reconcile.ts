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
import type { SaleLinesSnapshot } from './types';
import { lineTotal } from '../../domain/sale';
import type { Unit } from '../../domain/sale';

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
 * بيستبدل أسطر الفاتورة المحلية بلقطة السيرفر.
 *
 * رفض `lines_diverged` بيرجّع اللقطة دي، ومن غير الكتابة هنا الجهاز بيفضل شايف
 * أسطره القديمة — يعني السيرفر بيبعت حقيقة والجهاز بيرميها.
 */
async function restoreLines(tx: OpTx, saleId: string, snapshot: SaleLinesSnapshot): Promise<void> {
  if (!safeTable('sale_lines')) return;
  const rows = Array.isArray(snapshot.lines) ? snapshot.lines : [];
  const removedAt = new Date().toISOString();
  const keep: string[] = [];

  const sale = await tx.getOptional<{ shop_id: string | null; created_by: string | null }>(
    'SELECT shop_id, created_by FROM sales WHERE id = ?',
    [saleId],
  );

  // السطور الموجودة بتتحدّث في مكانها (الاسم والوحدة محليين)، واللي مش في
  // اللقطة بيتشال — يعني ما اترفعش للسيرفر. السطر اللي في اللقطة ومش موجود
  // محليًا بيتكتب (مراجعة ميوز جولة 10: كان بيتجاهل فيفضل غايب للأبد)،
  // و`line_total` بيتحسب من جديد بعد كل تعديل.
  for (const row of rows) {
    if (typeof row.line_id !== 'string') continue;
    keep.push(row.line_id);
    const qty = Number(row.qty ?? 0);
    const price = Number(row.price ?? 0);
    const existing = await tx.getOptional<{ unit: string | null }>(
      'SELECT unit FROM sale_lines WHERE id = ? AND sale_id = ?',
      [row.line_id, saleId],
    );
    const rawUnit = existing?.unit ?? row.unit ?? null;
    // `head` وحدة حقيقية زي الكيلو والقطعة (الذبح +1): من غيرها السطر المستعاد
    // بيتكتب بوحدة NULL وإجماليه صفر (مراجعة جيمناي هليوم، عالي-5).
    const unit =
      rawUnit === 'kg' || rawUnit === 'piece' || rawUnit === 'head' ? (rawUnit as Unit) : null;
    const removed = row.removed === true ? removedAt : null;
    if (existing) {
      // الوحدة مش معروفة؟ منغيّرش `line_total` بدل ما نحسبه بتربيع غلط.
      if (unit) {
        await tx.execute(
          `UPDATE sale_lines SET qty = ?, price_snapshot = ?, line_total = ?, removed_at = ?
           WHERE id = ? AND sale_id = ?`,
          [qty, price, lineTotal(unit, qty, price), removed, row.line_id, saleId],
        );
      } else {
        await tx.execute(
          `UPDATE sale_lines SET qty = ?, price_snapshot = ?, removed_at = ?
           WHERE id = ? AND sale_id = ?`,
          [qty, price, removed, row.line_id, saleId],
        );
      }
      continue;
    }
    await tx.execute(
      `INSERT INTO sale_lines (id, shop_id, sale_id, product_id, name_snapshot, unit, qty, ` +
        `original_price_snapshot, price_snapshot, price_overridden, line_total, removed_at, ` +
        `created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.line_id,
        sale?.shop_id ?? null,
        saleId,
        row.product_id ?? null,
        row.name ?? null,
        unit,
        qty,
        price,
        price,
        0,
        unit ? lineTotal(unit, qty, price) : 0,
        removed,
        new Date().toISOString(),
        sale?.created_by ?? null,
      ],
    );
  }

  const placeholders = keep.map(() => '?').join(', ');
  if (keep.length === 0) {
    await tx.execute('DELETE FROM sale_lines WHERE sale_id = ?', [saleId]);
  } else {
    await tx.execute(`DELETE FROM sale_lines WHERE sale_id = ? AND id NOT IN (${placeholders})`, [
      saleId,
      ...keep,
    ]);
  }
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
  lines: SaleLinesSnapshot | null = null,
): Promise<number> {
  const spec = opSpec(op.kind);
  const touched = spec?.touched?.(op.payload) ?? null;
  let restored = 0;

  // 0) لقطة أسطر السيرفر (رفض `lines_diverged`): الأسطر المحلية بتتستبدل بيها.
  let linesSaleId: string | null = null;
  let snapshotTotal: number | null = null;
  if (lines) {
    const saleId = (op.payload as { sale_id?: unknown }).sale_id;
    if (typeof saleId === 'string') {
      linesSaleId = saleId;
      if (typeof lines.total === 'number') snapshotTotal = lines.total;
      await restoreLines(tx, saleId, lines);
    }
  }

  // 1) `current` لو النوع بيعرف يقراه (أسعار/حد دين).
  if (current && spec?.restoreCurrent) {
    await spec.restoreCurrent(tx, current, op.targets);
    restored += op.targets.length;
    // `current` بيرجّع صف الفاتورة بس. الصفوف اللي العملية أنشأتها (دفعة، قيد
    // آجل، سطر متفائل) مالهاش لقطة في `before_json`، فبتتشال هنا — من غير كده
    // الجهاز بيفضل شايف فلوس ودين مش موجودين على السيرفر.
    // `current` بيرجّع صف الفاتورة بس. باقي الـtargets بترجع من لقطتها: اللي
    // مالهاش صف في اللقطة العملية أنشأته فيتشال، واللي ليها صف (سطر اتعدّل في
    // `update_sale_line`) بترجع أعمدة `touched` بتاعته — من غير ده السطر المعدّل
    // بيفضل بالقيمة المتفائلة (مراجعة ميوز جولة 3).
    // `current` بيجيب صف الفاتورة من السيرفر، و`total` فيه لسه صفر لأن الفاتورة
    // مفتوحة (بيتكتب عند الإتمام). كتابته بعد لقطة الأسطر كانت بتمسح الإجمالي
    // اللي اللقطة جابته (مراجعة ميوز جولة 10)، فبنرجّع إجمالي اللقطة بعده.
    if (snapshotTotal !== null && linesSaleId !== null) {
      await tx.execute('UPDATE sales SET total = ? WHERE id = ?', [snapshotTotal, linesSaleId]);
    }
    if (spec.dropCreated) {
      for (const target of op.targets) {
        // صف الفاتورة بيتولّاه `restoreCurrent` من `current` (أحدث من اللقطة).
        if (target.table === 'sales') continue;
        if (!(target.table in op.before)) continue;
        const snapshot = op.before[target.table]?.find((row) => row.id === target.id);
        if (snapshot) await restoreRow(tx, target, snapshot, touched);
        else await dropRow(tx, target);
      }
    }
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
