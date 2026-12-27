// صف `backup_runs`: الاستعلام بيتبني بـquoteLiteral لكل قيمة، ومفيش دمج نصي
// لقيمة جاية من برّه (المراجعة الموحّدة، ع-5).
//
// نقطتين اتصلحوا هنا:
//  1. `status` و`tag` كانوا بيدخلوا الاستعلام كده (`'${status}'`)، والتطهير
//     الوحيد كان على نص الخطأ.
//  2. القص عند 500 كان **بعد** مضاعفة الاقتباسات: لو علامة `'` وقعت عند الموضع
//     499، القص بيسيب `''` مقطوعة لنص واحد غير مغلق → `unterminated quoted
//     string`، وصف الفشل يضيع بالظبط وقت الحاجة إليه. القص بقى قبل الاقتباس.

import { log, redact } from './exec.mjs';
import { query, quoteLiteral } from './pg.mjs';

// نفس الحد اللي في `record_backup_run` (0082) و`record_service_ping` (0081).
export const ERROR_LIMIT = 500;

export function recordRunSql(status, tag, error) {
  const err = error == null ? 'null' : quoteLiteral(String(error).slice(0, ERROR_LIMIT));
  return `select public.record_backup_run(${quoteLiteral(status)}, ${quoteLiteral(tag)}, ${err})`;
}

export async function recordRun(cfg, status, tag, error, { required = true, skip = false } = {}) {
  if (skip) return;
  try {
    await query(cfg.dbUrl, recordRunSql(status, tag, error));
    log(`backup_runs: recorded ${status}`);
  } catch (e) {
    // التسجيل جزء من النسخة: لو وقع، الـjob بيفشل. صف فشل ما بيفشلش الـjob
    // نفسه (ده اللي بيفشل أصلاً)، والاستثناء الوحيد إن القاعدة مش متاحة.
    log(`backup_runs: could not record ${status} (${redact(e.message)})`);
    if (required && status === 'success') throw e;
  }
}
