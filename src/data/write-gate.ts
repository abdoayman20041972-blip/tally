/**
 * بوابة الكتابة الوحيدة (المرحلة 2، بند 2).
 *
 * كل كتابة من التطبيق على جدول متزامن بقت من هنا: عملية واحدة = UUID واحد =
 * صف واحد في `pending_ops` = نداء `apply_operation` واحد. الكتابة المحلية
 * (القيمة المتفائلة) وصف العملية بيتكتبوا في **معاملة واحدة**، فمستحيل يوجد
 * صف متزامن من غير عمليته أو عملية من غير صفوفها.
 *
 * ليه ده مهم: قبل كده كل `CrudEntry` كانت عملية مستقلة، فدفعة أسعار لـ20 صنف
 * كانت 20 عملية (مش ذرية)، و`op_id` مشتق من صف واحد فممكن يتصادم.
 */
import { getDb } from './db';
import { PAYLOAD_MAX_BYTES, payloadBytes } from './ops/limits';
import { opSpec } from './ops/specs';
import type { OpTarget, OpTx, OpValues } from './ops/types';
import { safeTable } from './ops/types';
import { nudgeUpload } from './ops-nudge';
import { insertOp, markQueueDirty, type QueueDb } from './repos/pending-ops';
import { currentUserId } from './repos/identity';

export interface SubmitResult {
  opId: string;
  targets: OpTarget[];
}

/**
 * اعتماديات البوابة. `nudge` هو النداء اللي بيخلّي الرفع يحصل فورًا بعد
 * العملية (شوف `ops-nudge.ts`): من غيره، إنشاء بحمولة بس (من غير صف محلي)
 * بيستنى أول كتابة تانية أو إعادة فتح التطبيق.
 */
export interface SubmitDeps {
  db?: QueueDb;
  nudge?: () => void;
}

export class GateError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'GateError';
  }
}

/**
 * لقطة الصفوف قبل الكتابة — أساس رجوع الصف فورًا لو اترفض.
 *
 * مخدوعة بره الملف عشان اختبارات المصالحة تبني اللقطة بنفس الدالة اللي البوابة
 * بتستخدمها، مش بشكل يدوي ممكن يختلف عن الإنتاج (مراجعة ميوز جولة 2، حرج-4).
 */
export async function snapshot(
  tx: OpTx,
  targets: OpTarget[],
): Promise<Record<string, Record<string, unknown>[]>> {
  const before: Record<string, Record<string, unknown>[]> = {};
  for (const target of targets) {
    if (!safeTable(target.table)) throw new GateError('bad-target-table');
    // المفتاح بيتسجل حتى لو الصف مش موجود: ده اللي بيفرّق بين «الصف مش موجود
    // قبل العملية» (تتشال لو اترفضت) و«مفيش لقطة خالص» (صف قديم، ما يتلمسش).
    before[target.table] = before[target.table] ?? [];
    const row = await tx.getOptional<Record<string, unknown>>(
      `SELECT * FROM ${target.table} WHERE id = ?`,
      [target.id],
    );
    if (!row) continue;
    before[target.table]?.push(row);
  }
  return before;
}

/**
 * بتسجّل عملية وبتطبق قيمتها المتفائلة محليًا.
 * بترمي `GateError` لو النوع مش معروف أو الحمولة مش مكتملة — قبل أي كتابة.
 */
export async function submitOp(
  kind: string,
  values: OpValues,
  deps: SubmitDeps = {},
): Promise<SubmitResult> {
  const spec = opSpec(kind);
  if (!spec) throw new GateError(`unknown-kind:${kind}`);
  const payload = spec.payload(values);
  if (!payload) throw new GateError(`bad-values:${kind}`);

  const db = deps.db ?? (getDb() as unknown as QueueDb);
  // صاحب العملية: الطابور معزول بالمستخدم، فتبديل الحساب ما بيرفعش شغل حد
  // بحساب حد تاني (خطة المرحلة 3، بند 5).
  const userId = await currentUserId();
  const opId = crypto.randomUUID();
  const performedAt = new Date().toISOString();
  const full = { kind, op_id: opId, performed_at: performedAt, ...payload };
  // السيرفر بيرفض أي حمولة أكبر من 32KB (0031) — بنرفضها هنا قبل أي كتابة.
  if (payloadBytes(full) > PAYLOAD_MAX_BYTES) throw new GateError(`payload-too-large:${kind}`);

  const targets = await db.writeTransaction(async (tx) => {
    const rows = await spec.targets(tx, values, opId);
    const before = await snapshot(tx, rows);
    await insertOp(tx, {
      opId,
      kind,
      performedAt,
      payload: full,
      before,
      targets: rows,
      userId,
    });
    await spec.apply(tx, values, rows, opId);
    return rows;
  });

  // العملية في القاعدة خلاص؛ العلامة بتخلي الـconnector يقراها في أول دورة.
  markQueueDirty();
  // وإشارة الرفع فورًا: أنواع الإنشاء مالهاش `CrudEntry` ينادي دورة الرفع.
  (deps.nudge ?? nudgeUpload)();
  return { opId, targets };
}
