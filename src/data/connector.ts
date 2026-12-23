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
import { buildAdminPayload, interpretApplyResult, isAdminTable, mergeAdminData } from './admin-ops';
import { opIdFor } from './repos/upload-op-id';
import { readInstallId } from './repos/device';
import { getDb } from './db';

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

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    for (const op of transaction.crud) {
      const rejection = rejectUploadOp(op);
      if (rejection) {
        // مفيش مخرج تاني: الصف بيتحول لقائمة «فشل رفعه» والطابور بيكمّل،
        // بدل ما الطابور يقف للأبد والمستخدم يتحبس من غير مسار.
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
        // الكتابة الإدارية بتمر بنفس تصنيف الأخطاء والعدّاد والـdead-letter
        // (مراجعة هليوم، حرج-3): قبل كده كانت بره الـtry فخطأ RPC واحد كان
        // بيعلّق رأس الطابور للأبد.
        if (isAdminTable(op.table)) {
          await this.uploadAdminOp(op);
          continue;
        }
        await this.uploadOp(op);
        clearUploadAttempt(key);
        // نجح: الشارة ترجع طبيعية مهما كان فشل قبل كده.
        markUploadOk();
      } catch (error) {
        const message = (error as { message?: string }).message ?? 'خطأ رفع';
        const kind = classifyUploadError(error);
        // المؤقت (شبكة/مهلة/429/5xx/401/403) بيتعاد من غير ما يحرق عدّاد المحاولات،
        // ومن غير ما يتسجل في سجل الأخطاء: النت بيرجع لوحده، والسجل كان بيتملي
        // بـ`Failed to fetch` على كل تقطيعة شبكة والعمليات بتنجح بعدها.
        if (kind === 'transient') {
          markTransientUploadFailure();
          throw error;
        }
        logError('sync.upload', error);
        const attempts = bumpUploadAttempt(key);
        // المش معروف بيتحسب، وبعد الحد بيروح dead-letter — مفيش صف بيعلّق الطابور للأبد.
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

  /**
   * كتابة إدارية: بتتحول لحمولة `apply_operation` وتتنادى RPC واحد.
   * `rejected` رفض نهائي (رسالة + سبب، من غير إعادة)، و`review` مقبولة للمالك،
   * وأي رد غير متوقع بيتعاد — نفس تصنيف المرحلة 0.
   */
  private async uploadAdminOp(op: CrudEntry): Promise<void> {
    if (!supabase) throw new Error('supabase-not-configured');
    const key = attemptKey(op.table, op.id);
    const opId = await opIdFor(readInstallId(), op.table, op.clientId);
    // الصف كامل من القاعدة المحلية + الأعمدة المتغيّرة فوقه (PATCH بيبعت المتغيّر بس).
    let localRow: Record<string, unknown> | null = null;
    try {
      localRow = await getDb().get<Record<string, unknown>>(
        `select * from ${op.table} where id = ?`,
        [op.id],
      );
    } catch {
      localRow = null;
    }
    // وقت التنفيذ المحلي مش وقت الرفع (مراجعة هليوم، عالي-4): بناخده من صف
    // القاعدة المحلية، وnew Date() احتياطي لما الصف مش موجود.
    const performedAt =
      (typeof localRow?.updated_at === 'string' && localRow.updated_at) ||
      (typeof localRow?.created_at === 'string' && localRow.created_at) ||
      new Date().toISOString();
    const payload = buildAdminPayload(
      {
        table: op.table,
        id: op.id,
        op: op.op,
        opData: mergeAdminData(op.opData, localRow),
        // الأعمدة اللي اتغيّرت فعلًا: صلاحية سجل العمليات بترفض أي عمود تاني
        // على shop_members (شوف buildAdminPayload).
        changed: Object.keys(op.opData ?? {}),
      },
      opId,
      performedAt,
    );
    if (!payload) {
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

    const { data, error, status } = await supabase.rpc('apply_operation', { payload });
    if (error) throw withStatus(error, status);

    const { outcome, reason } = interpretApplyResult((data ?? null) as { status?: string } | null);
    if (outcome === 'rejected') {
      recordFailedUpload({
        op: op.op,
        table: op.table,
        rowId: op.id,
        data: op.opData ?? {},
        message: reason,
        attempts: 0,
      });
      recordSyncIssue(`rejected ${op.table}:${op.id}: ${reason}`);
      markUploadProblem();
      return;
    }
    if (outcome === 'retry') {
      throw Object.assign(new Error(`apply-operation-${reason}`), { status: 500 });
    }
    // applied أو review: العملية اتقبلت على السيرفر (review مستنية المالك) — الطابور بيكمّل.
    clearUploadAttempt(key);
    markUploadOk();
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
