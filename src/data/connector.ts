/**
 * موصّل PowerSync (خطة 7.1 و7.9).
 * المرحلة 0: الرفع لجدول التجربة poc_notes بس عن طريق PostgREST — ده استثناء PoC موثّق في DECISIONS.md.
 * المرحلة 1 بتحوّل uploadData لـ apply_operation.
 *
 * قواعد الرفع هنا:
 * - أي جدول غير poc_notes: المعاملة ما تتعلّمش مكتملة، وبنرمي خطأ واضح عشان المزامنة تقف بدل ما الكتابة تضيع بصمت.
 * - نوع العملية بيتنفّذ زي ما هو: PUT = upsert، PATCH = update للأعمدة المتغيرة بس، DELETE = delete.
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
import { isPermanentUploadError } from './upload-errors';

export { isPermanentUploadError };

const POC_TABLE = 'poc_notes';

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
      if (op.table !== POC_TABLE) {
        const message = `unexpected-table:${op.table}`;
        recordSyncIssue(message);
        throw new Error(`${message} — الرفع في المرحلة 0 لـ${POC_TABLE} بس`);
      }
      try {
        await this.uploadOp(op);
      } catch (error) {
        logError('sync.upload', error);
        if (!isPermanentUploadError(error)) throw error;
        recordSyncIssue(
          `${op.op} ${op.table} ${op.id}: ${(error as { message?: string }).message ?? 'خطأ دائم'}`,
        );
      }
    }

    await transaction.complete();
  }

  private async uploadOp(op: CrudEntry): Promise<void> {
    if (!supabase) throw new Error('supabase-not-configured');
    const data = op.opData ?? {};

    if (op.op === UpdateType.DELETE) {
      const { error } = await supabase.from(POC_TABLE).delete().eq('id', op.id);
      if (error) throw error;
      return;
    }

    if (op.op === UpdateType.PATCH) {
      const { error } = await supabase.from(POC_TABLE).update(data).eq('id', op.id);
      if (error) throw error;
      return;
    }

    const { error } = await supabase
      .from(POC_TABLE)
      .upsert({ id: op.id, ...data }, { onConflict: 'id', ignoreDuplicates: false });
    if (error) throw error;
  }
}
