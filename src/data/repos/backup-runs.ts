/**
 * آخر نسخة احتياطية (خطة المرحلة 7، بند 5) — استعلام مباشر، مفيش جدول محلي.
 *
 * القرار (مسجّل في `DECISIONS.md`): `backup_runs` صفوف مشروع كاملة بلا
 * `shop_id`، فاستريم PowerSync عليها مش مضمون. الكارت بيقرا كل مرة بيتفتح،
 * وبلا نت بيقول «مش معروفة دلوقتي» بدل ما يعرض صف قديم كأنه الحالة الحالية.
 */
import { supabase } from '../supabase';
import type { BackupRunRow } from '../../domain/backup-card';

export type LastBackupResult = { status: 'ok'; row: BackupRunRow | null } | { status: 'unknown' };

export async function readLastBackupRun(): Promise<LastBackupResult> {
  if (!supabase) return { status: 'unknown' };
  const { data, error } = await supabase
    .from('backup_runs')
    .select('status, ran_at, release_tag, error')
    .order('ran_at', { ascending: false })
    .limit(1);
  if (error) return { status: 'unknown' };
  const row = Array.isArray(data) && data.length > 0 ? (data[0] as BackupRunRow) : null;
  return { status: 'ok', row };
}
