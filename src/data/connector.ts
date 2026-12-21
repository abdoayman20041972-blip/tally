/**
 * موصّل PowerSync (خطة 7.1 و7.9).
 * المرحلة 0: الرفع لجدول التجربة poc_notes بس عن طريق PostgREST — ده استثناء PoC موثّق في DECISIONS.md.
 * المرحلة 1 بتحوّل uploadData لـ apply_operation.
 *
 * قواعد الرفع هنا:
 * - أي جدول غير poc_notes: المعاملة ما تتعلّمش مكتملة، وبنرمي خطأ واضح عشان المزامنة تقف بدل ما الكتابة تضيع بصمت.
 * - نوع العملية بيتنفّذ زي ما هو: PUT = upsert، PATCH = update للأعمدة المتغيرة بس.
 * - DELETE ممنوع تماماً (خطة 5.1): لو وصلت، الطابور بيقف بدل ما الحذف يتفشل بصمت.
 * - خطأ تحقق دائم (البيانات نفسها غلط) بيتسجل ويتعدى، وأي خطأ تاني (شبكة، 403، 408، 429،
 *   صلاحيات، جدول مش موجود) بيتعاد والصف بيفضل في الطابور — شوف upload-errors.ts.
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
import { recordFailedUpload } from './failed-uploads';

/** بعد كام محاولة مؤقتة الصف يتحول لقائمة «فشل رفعه» والطابور يكمّل. */
const MAX_UPLOAD_ATTEMPTS = 5;

export { isPermanentUploadError };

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
        continue;
      }
      const key = attemptKey(op.table, op.id);
      try {
        await this.uploadOp(op);
        clearUploadAttempt(key);
      } catch (error) {
        logError('sync.upload', error);
        const message = (error as { message?: string }).message ?? 'خطأ رفع';
        const kind = classifyUploadError(error);
        // المؤقت (شبكة/مهلة/429/5xx/401/403) بيتعاد من غير ما يحرق عدّاد المحاولات.
        if (kind === 'transient') throw error;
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
      }
    }

    await transaction.complete();
  }

  private async uploadOp(op: CrudEntry): Promise<void> {
    if (!supabase) throw new Error('supabase-not-configured');
    const data = op.opData ?? {};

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
