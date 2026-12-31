/**
 * بوابة الصلاحيات (خطة 7.3): قياس حقيقي بجلسة واحدة بس.
 * - استعلام بعميل anon مستقل من غير أي جلسة محفوظة.
 * - استعلام بعميل التطبيق (الجلسة المسجّلة).
 * لازم النتيجتين يختلفوا: anon مرفوض، والمسجّل مسموح.
 *
 * خطأ شبكة أو 500 مش دليل على «مرفوض»: القياس في الحالة دي «مش معروف»
 * والبوابة ما تنجحش — عشان مايبقاش فيه إيجابي كاذب.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * نتيجة القياس: مسموح (وفيه صفوف فعلاً)، مرفوض بحكم صريح من السيرفر،
 * مسموح بس صفر صفوف (يعني العزل شغال أو السياسة بايظة — مش نجاح)، أو ما اتقاسش.
 */
export type ProbeOutcome = 'allowed' | 'denied' | 'empty' | 'unknown' | 'signed-out';

export interface GateProbe {
  allowed: boolean;
  rows: number | null;
  /** كود HTTP اللي رجع من PostgREST (401 للممنوع، 200 للمسموح). */
  status: number | null;
  code: string | null;
  outcome: ProbeOutcome;
}

export type GateVerdict = 'pass' | 'fail' | 'unknown' | 'signed-out';

export interface GateResult {
  anon: GateProbe;
  member: GateProbe;
  passed: boolean;
  verdict: GateVerdict;
}

/** الجدول اللي بنقيس عليه — نفس جدول التجربة. */
export const GATE_TABLE = 'poc_notes';

/** الأكواد اللي معناها «مرفوض» بحكم السيرفر، مش خطأ عابر. */
const DENIED_CODES = new Set(['42501', 'PGRST301', 'PGRST302']);

function isDenial(status: number | null, code: string | null): boolean {
  if (code && DENIED_CODES.has(code)) return true;
  return status === 401 || status === 403;
}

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
    const outcome: ProbeOutcome = isDenial(httpStatus, code) ? 'denied' : 'unknown';
    return { allowed: false, rows: null, status: httpStatus, code, outcome };
  }
  // «مسموح» بلا صفوف مش نجاح: ممكن السياسة بتخفي كل حاجة (كسر /poc مثلاً).
  const rows = count ?? 0;
  const outcome: ProbeOutcome = rows > 0 ? 'allowed' : 'empty';
  return { allowed: outcome === 'allowed', rows, status: httpStatus, code: null, outcome };
}

export interface GateOptions {
  table?: string;
  /** فيه جلسة مسجّلة على الجهاز؟ من غير جلسة، ناحية «بحساب» مش قابلة للقياس أصلاً. */
  hasSession?: boolean;
}

export async function runPermissionGate(
  anonClient: SupabaseClient,
  memberClient: SupabaseClient,
  options: GateOptions = {},
): Promise<GateResult> {
  const table = options.table ?? GATE_TABLE;
  const hasSession = options.hasSession ?? true;
  const anon = await probeTable(anonClient, table);
  // من غير جلسة، استعلام «بحساب» بيرجع 401 مش لأنه ممنوع، بل لأن مفيش حساب.
  // نسيبه «محتاج تسجيل دخول» بدل ما نحوّله فشل مضلل للمستخدم.
  if (!hasSession) {
    return {
      anon,
      member: { allowed: false, rows: null, status: null, code: null, outcome: 'signed-out' },
      passed: false,
      verdict: 'signed-out',
    };
  }
  const member = await probeTable(memberClient, table);
  // fail-closed: البوابة ما بتنجحش غير لما الـanon يترفض والعضو يقرا صفوف فعلاً.
  // خطأ شبكة = «مش معروف»؛ عضو مسموح بصفر صفوف = فشل، لأن ده بالظبط شكل كسر
  // العزل أو سياسة بتخفي كل حاجة.
  // anon مسموح = العزل مكسور بحكم السيرفر نفسه، وده أقوى دليل من أي قياس تاني:
  // حتى لو العضو «مش معروف» الحكم فشل، مش «مش معروف» — وإلا بنخفي كسر مؤكد.
  const verdict: GateVerdict =
    anon.outcome === 'allowed'
      ? 'fail'
      : anon.outcome === 'denied' && member.outcome === 'allowed'
        ? 'pass'
        : anon.outcome === 'unknown' || member.outcome === 'unknown'
          ? 'unknown'
          : 'fail';
  return { anon, member, passed: verdict === 'pass', verdict };
}
