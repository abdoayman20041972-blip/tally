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
