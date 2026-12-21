/**
 * موصّل PowerSync (خطة 7.1 و7.9).
 * المرحلة 0: الرفع لجدول التجربة poc_notes بس عن طريق PostgREST — ده استثناء PoC موثّق في DECISIONS.md.
 * المرحلة 1 بتحوّل uploadData لـ apply_operation.
 *
 * قواعد الرفع هنا:
 * - أي جدول غير poc_notes: المعاملة ما تتعلّمش مكتملة، وبنرمي خطأ واضح عشان المزامنة تقف بدل ما الكتابة تضيع بصمت.
 * - نوع العملية بيتنفّذ زي ما هو: PUT = upsert، PATCH = update للأعمدة المتغيرة بس، DELETE = delete.
 * - خطأ تحقق دائم (البيانات نفسها غلط) بيتسجل ويتعدى، وخطأ شبكة أو سيرفر مؤقت بيتعاد.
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

const POC_TABLE = 'poc_notes';

/** أكواد Postgres اللي معناها إن الصف نفسه غلط: إعادة المحاولة مش هتنجح أبداً. */
const PERMANENT_CODES = new Set(['23502', '23503', '23505', '23514', '22P02', '42501', '42P01']);

interface PostgrestLikeError {
  code?: string;
  message?: string;
  status?: number;
}

export function isPermanentUploadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { code, status } = error as PostgrestLikeError;
  if (code && PERMANENT_CODES.has(code)) return true;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 401;
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  async fetchCredentials(): Promise<PowerSyncCredentials> {
    if (!supabase) throw new Error('supabase-not-configured');
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const token = data.session?.access_token;
    if (!token) throw new Error('no-session');
    return { endpoint: config.powerSyncUrl, token };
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
          `${op.op} ${op.table} ${op.id}: ${(error as PostgrestLikeError).message ?? 'خطأ دائم'}`,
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
