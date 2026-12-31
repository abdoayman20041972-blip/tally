/**
 * موصّل PowerSync (خطة 7.1 و7.9).
 * المرحلة 0: الرفع لجدول التجربة poc_notes بس عن طريق PostgREST — ده استثناء PoC موثّق في DECISIONS.md.
 * المرحلة 1 بتحوّل uploadData لـ apply_operation.
 *
 * قواعد الرفع هنا:
 * - أي جدول غير poc_notes، وأي DELETE (ممنوع، خطة 5.1): الصف بيروح قائمة «فشل رفعه»
 *   والطابور بيكمّل — المستخدم بيقرر «حاول تاني» أو «تجاهل». مفيش قفل للطابور.
 * - نوع العملية بيتنفّذ زي ما هو: PUT = upsert، PATCH = update للأعمدة المتغيرة بس.
 * - أعمدة بيكتبها السيرفر (`written_while_inactive`، 0026) بتتشال قبل الرفع.
 * - خطأ تحقق دائم (البيانات نفسها غلط) بيروح «فشل رفعه» فوراً. الشبكة و5xx و401/403/408/429
 *   بيتعادوا من غير ما يحرقوا عدّاد المحاولات. 42501/42P01/23503 (صلاحيات/جدول ناقص/مفتاح
 *   أجنبي) بيتحسبوا بحد 5 محاولات وبعدها «فشل رفعه» — شوف upload-errors.ts.
 */
import {
  UpdateType,
  type PowerSyncBackendConnector,
  type PowerSyncCredentials,
  type AbstractPowerSyncDatabase,
  type CrudEntry,
} from '@powersync/web';
import { config } from '../infra/config';
import { supabase } from './supabase';
import { logError } from '../infra/logger';
import { recordSyncIssue } from './sync-errors';
import {
  classifyUploadError,
  decideUploadFailure,
  isPermanentUploadError,
  POC_TABLE,
  rejectUploadOp,
} from './upload-errors';
import { attemptKey, bumpUploadAttempt, clearUploadAttempt } from './upload-attempts';
import { markTransientUploadFailure, markUploadOk, markUploadProblem } from './sync-signal';
import { recordFailedUpload } from './failed-uploads';
import { adminKindFor, buildAdminPayload, mergeAdminData } from './admin-ops';
import { opIdFor } from './repos/upload-op-id';
import { readInstallId } from './repos/device';
import { getDb } from './db';
import { GATE_TABLES } from './ops/specs';
import { requestDrain, type DrainDeps, type OpRpcResult } from './ops-upload';
import { currentUserId } from './repos/identity';
import { resequenceOpenSale } from './repos/sale-resequence';
import {
  clearQueueDirty,
  countPending,
  hasOpForTarget,
  insertOp,
  markQueueDirty,
  queueDirty,
  type QueueDb,
} from './repos/pending-ops';

/** بعد كام محاولة مؤقتة الصف يتحول لقائمة «فشل رفعه» والطابور يكمّل. */
const MAX_UPLOAD_ATTEMPTS = 5;

export { isPermanentUploadError };

/**
 * أعمدة السيرفر هو اللي بيكتبها: `written_while_inactive` (0026) بتتحسب في
 * BEFORE INSERT، والكلاينت مالوش صلاحية عليها. الصف المحلي فيه العمود (للعرض)،
 * فرفعه زي ما هو بيخلي الإدخال يترفض بـ42501 والكتابة تضيع — بنشيله قبل الرفع.
 */
const SERVER_OWNED_COLUMNS = ['written_while_inactive'];

function withoutServerOwnedColumns(data: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...data };
  for (const column of SERVER_OWNED_COLUMNS) delete copy[column];
  return copy;
}

/** postgrest-js بيرجّع status على الرد مش على الخطأ — بنلزقه عشان التصنيف يشتغل. */
function withStatus(error: unknown, status: number | undefined): unknown {
  if (!error || typeof error !== 'object' || typeof status !== 'number') return error;
  return Object.assign(error as Record<string, unknown>, { status });
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  async fetchCredentials(): Promise<PowerSyncCredentials> {
    if (!supabase) throw new Error('supabase-not-configured');
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const session = data.session;
    if (!session?.access_token) throw new Error('no-session');
    // expiresAt بيخلي PowerSync يجدّد التوكن قبل انتهائه بدل ما يفشل الرفع فجأة.
    const expiresAt =
      typeof session.expires_at === 'number' ? new Date(session.expires_at * 1000) : undefined;
    return { endpoint: config.powerSyncUrl, token: session.access_token, expiresAt };
  }

  /**
   * دورة الرفع (المرحلة 2، بند 2):
   * 1. صفوف `ps_crud` اللي وصلت: `poc_notes` زي ما هي، وجداول البوابة صداها
   *    بيتساب (العملية هي اللي بترفع)، وأي صف إداري قديم من كلاينت ما قبل
   *    الترقية بيتحوّل لعملية بنفس `op_id` المشتق فمش بيضيع.
   * 2. بعدين طابور `pending_ops` بيتفرّغ: عملية = نداء واحد.
   */
  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();

    if (transaction) {
      for (const op of transaction.crud) {
        if (GATE_TABLES.has(op.table)) {
          await this.settleGateEcho(op);
          continue;
        }
        const rejection = rejectUploadOp(op);
        if (rejection) {
          recordFailedUpload({
            op: op.op,
            table: op.table,
            rowId: op.id,
            data: op.opData ?? {},
            message: rejection,
            attempts: 0,
          });
          recordSyncIssue(rejection);
          markUploadProblem();
          continue;
        }
        const key = attemptKey(op.table, op.id);
        try {
          await this.uploadOp(op);
          clearUploadAttempt(key);
          markUploadOk();
        } catch (error) {
          const message = (error as { message?: string }).message ?? 'خطأ رفع';
          const kind = classifyUploadError(error);
          if (kind === 'transient') {
            markTransientUploadFailure();
            throw error;
          }
          logError('sync.upload', error);
          const attempts = bumpUploadAttempt(key);
          if (decideUploadFailure(kind, attempts, MAX_UPLOAD_ATTEMPTS) === 'retry') throw error;
          recordFailedUpload({
            op: op.op,
            table: op.table,
            rowId: op.id,
            data: op.opData ?? {},
            message,
            attempts,
          });
          clearUploadAttempt(key);
          recordSyncIssue(`${op.op} ${op.table} ${op.id}: ${message} (${attempts} محاولة)`);
          markUploadProblem();
        }
      }
      await transaction.complete();
    }

    if (!(await this.hasQueuedWork(database))) return;
    try {
      await requestDrain(defaultDrainDeps());
    } catch (error) {
      if (classifyUploadError(error) === 'transient') markTransientUploadFailure();
      throw error;
    }
  }

  /**
   * فيه شغل في الطابور؟ المصدر `pending_ops`، والعلامة احتياط.
   *
   * العلامة لوحدها كانت نقطة فشل واحدة: ضياعها (تخزين ممنوع، مسح بيانات
   * الموقع، استثناء في الكتابة) كان بيوقف تفريغ صفوف موجودة في القاعدة.
   * القاعدة مش مقروءة (مخطط قديم، مسح، أول فتح)؟ العلامة هي اللي بتحكم.
   */
  private async hasQueuedWork(database: AbstractPowerSyncDatabase): Promise<boolean> {
    let queued: number | null = null;
    try {
      // بنفس شرط الرفع: طابور المستخدم الحالي بس. من غير `userId` العدّاد
      // بيسأل عن صفوف بلا صاحب، والتفريغ ما بيحصلش أبدًا (مراجعة ميوز جولة 11).
      queued = await countPending(database as unknown as QueueDb, await currentUserId());
    } catch {
      queued = null;
    }
    if (queued === 0) {
      clearQueueDirty();
      return false;
    }
    return queued === null ? queueDirty() : true;
  }

  /**
   * صف متزامن على جدول بوابة: لو فيه عملية لمسته، ده صداها (العملية هي اللي
   * هترفعه). لو مفيش، يبقى صف قديم من كلاينت قبل الترقية — بيتحوّل لعملية
   * بنفس `op_id` المشتق بدل ما يتساب أو يترفع مرتين.
   */
  private async settleGateEcho(op: CrudEntry): Promise<void> {
    const db = getDb() as unknown as QueueDb;
    if (await hasOpForTarget(db, op.table, op.id)) return;

    const kind = adminKindFor(op.table, op.op);
    const opId = await opIdFor(readInstallId(), op.table, op.clientId);
    let localRow: Record<string, unknown> | null = null;
    try {
      localRow = await db.getOptional<Record<string, unknown>>(
        `select * from ${op.table} where id = ?`,
        [op.id],
      );
    } catch {
      localRow = null;
    }
    const performedAt =
      (typeof localRow?.updated_at === 'string' && localRow.updated_at) ||
      (typeof localRow?.created_at === 'string' && localRow.created_at) ||
      new Date().toISOString();
    const payload = kind
      ? buildAdminPayload(
          {
            table: op.table,
            id: op.id,
            op: op.op,
            opData: mergeAdminData(op.opData, localRow),
            changed: Object.keys(op.opData ?? {}),
          },
          opId,
          performedAt,
        )
      : null;

    if (!kind || !payload) {
      const message = `bad-admin-payload:${op.table}:${op.id}`;
      recordFailedUpload({
        op: op.op,
        table: op.table,
        rowId: op.id,
        data: op.opData ?? {},
        message,
        attempts: 0,
      });
      recordSyncIssue(message);
      markUploadProblem();
      return;
    }

    await db.writeTransaction(async (tx) => {
      await insertOp(tx, {
        opId,
        kind,
        performedAt,
        payload,
        // مفيش لقطة: الكتابة حصلت في نسخة قديمة. الرفض ما بيرجّعش صف مش معروف.
        before: {},
        targets: [{ table: op.table, id: op.id }],
      });
    });
    markQueueDirty();
  }

  private async uploadOp(op: CrudEntry): Promise<void> {
    if (!supabase) throw new Error('supabase-not-configured');
    const data = withoutServerOwnedColumns(op.opData ?? {});

    if (op.op === UpdateType.PATCH) {
      // select('id') عشان نعرف إذا التحديث مسّ صف فعلاً: صفر صفوف = الصف مش موجود
      // على السيرفر، وده انحراف صامت بين الجهاز والسيرفر لو حسبناه نجاح.
      const {
        data: updated,
        error,
        status,
      } = await supabase.from(POC_TABLE).update(data).eq('id', op.id).select('id');
      if (error) throw withStatus(error, status);
      if (!updated || updated.length === 0) {
        const missing = new Error('patch-missing-row');
        throw Object.assign(missing, { code: 'PATCH_MISSING_ROW', status: 404 });
      }
      return;
    }

    const { error, status } = await supabase
      .from(POC_TABLE)
      .upsert({ id: op.id, ...data }, { onConflict: 'id', ignoreDuplicates: false });
    if (error) throw withStatus(error, status);
  }
}

/** اعتماديات الطابور في الإنتاج: `apply_operation` على Supabase. */
export function defaultDrainDeps(): DrainDeps {
  return {
    db: getDb() as unknown as QueueDb,
    resequence: resequenceOpenSale,
    call: async (payload: Record<string, unknown>): Promise<OpRpcResult> => {
      if (!supabase) throw new Error('supabase-not-configured');
      const { data, error, status } = await supabase.rpc('apply_operation', { payload });
      return { data: data ?? null, error: error ?? null, status };
    },
  };
}
