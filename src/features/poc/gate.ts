/**
 * بوابة الصلاحيات (خطة 7.3): قياس حقيقي بجلسة واحدة بس.
 * - استعلام بعميل anon مستقل من غير أي جلسة محفوظة.
 * - استعلام بعميل التطبيق (الجلسة المسجّلة).
 * لازم النتيجتين يختلفوا: anon مرفوض، والمسجّل مسموح.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface GateProbe {
  allowed: boolean;
  rows: number | null;
  /** كود HTTP اللي رجع من PostgREST (401 للممنوع، 200 للمسموح). */
  status: number | null;
  code: string | null;
}

export interface GateResult {
  anon: GateProbe;
  member: GateProbe;
  passed: boolean;
}

/** الجدول اللي بنقيس عليه — نفس جدول التجربة. */
export const GATE_TABLE = 'poc_notes';

export async function probeTable(
  client: SupabaseClient,
  table: string = GATE_TABLE,
): Promise<GateProbe> {
  const { count, error, status } = await client
    .from(table)
    .select('id', { count: 'exact', head: true });
  const httpStatus = typeof status === 'number' ? status : null;
  if (error) {
    // supabase-js بيرجّع أحياناً خطأ من غير code (401 من البوابة) — الحالة نفسها هي الدليل.
    const code = error.code ?? (httpStatus ? String(httpStatus) : null);
    return { allowed: false, rows: null, status: httpStatus, code };
  }
  return { allowed: true, rows: count ?? 0, status: httpStatus, code: null };
}

export async function runPermissionGate(
  anonClient: SupabaseClient,
  memberClient: SupabaseClient,
  table: string = GATE_TABLE,
): Promise<GateResult> {
  const [anon, member] = await Promise.all([
    probeTable(anonClient, table),
    probeTable(memberClient, table),
  ]);
  return { anon, member, passed: !anon.allowed && member.allowed };
}
