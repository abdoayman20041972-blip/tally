// هوية المشروع من رابط الاتصال: `<role>.<ref>` في اسم المستخدم (pooler) أو
// `db.<ref>.supabase.co` في الهوست (اتصال مباشر).
//
// الحارس بيستخدمها في مكانين: استنتاج ref الهدف، ومقارنة `SUPABASE_PROJECT_REF`
// بالمصدر. الحالتان اللي اتصلحوا هنا (المراجعة الموحّدة، ل-10):
//  - الهوست كان بيتقارن بـ`/i` من غير `toLowerCase()`، فـ`DB.<ref>.SUPABASE.CO`
//    كان بيطلع `null`.
//  - اسم المستخدم كان بيتقرا بـ`^[^.]+[.]([a-z0-9]{16,})$`، فأي دور فيه نقطة
//    (زي `postgres.<ref>` على pooler فرعي أو دور مخصص باسم مركّب) كان بيفشل
//    المطابقة. القراءة بقت من آخر نقطة.

export function projectRefFromUrl(url) {
  try {
    const u = new URL(url);
    const user = decodeURIComponent(u.username ?? '');
    const fromUser = /\.([a-z0-9]{16,})$/i.exec(user);
    if (fromUser) return fromUser[1].toLowerCase();
    const fromHost = /^db\.([a-z0-9]{16,})\.supabase\.co$/i.exec(u.hostname ?? '');
    if (fromHost) return fromHost[1].toLowerCase();
    return null;
  } catch {
    return null;
  }
}
