/**
 * موصّل PowerSync (خطة 7.1 و7.9).
 * المرحلة 0: الرفع لجدول التجربة poc_notes بس عن طريق PostgREST — ده استثناء PoC موثّق في DECISIONS.md.
 * المرحلة 1 بتحوّل uploadData لـ apply_operation.
 */
import type {
  PowerSyncBackendConnector,
  PowerSyncCredentials,
  AbstractPowerSyncDatabase,
  CrudEntry,
} from '@powersync/web';
import { config } from '../infra/config';
import { supabase } from './supabase';
import { logError } from '../infra/logger';

interface CrudBatchLike {
  crud: CrudEntry[];
  complete: (writeCheckpoint?: string) => Promise<void>;
}

const pocTable = 'poc_notes';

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
    const transaction = (await database.getNextCrudTransaction()) as unknown as CrudBatchLike | null;
    if (!transaction) return;

    const rows = transaction.crud
      .filter((op) => op.table === pocTable)
      .map((op) => ({
        id: op.id,
        ...op.opData,
      }));

    if (rows.length > 0 && supabase) {
      const { error } = await supabase
        .from(pocTable)
        .upsert(rows, { onConflict: 'id', ignoreDuplicates: false });
      if (error) {
        logError('sync.upload', error.message);
        throw error;
      }
    }

    await transaction.complete();
  }
}
