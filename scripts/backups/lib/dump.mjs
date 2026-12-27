// أمر pg_dump: النطاق (public + auth.users/identities + سجل الترحيلات) والأمر
// المسجل في المانيفست.
//
// بيانات auth: users وidentities بس. القايمة بتتولّد من الكتالوج وقت الـdump،
// فأي جدول auth جديد بيدخل الاستثناء لوحده بدل ما يتنسى.

export const AUTH_DATA_TABLES = ['users', 'identities'];

export async function authDataExclusions(session) {
  const tables = (
    await session.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'auth' and c.relkind in ('r', 'p', 'm') order by 1`,
    )
  ).map(([name]) => name);
  return tables.filter((name) => !AUTH_DATA_TABLES.includes(name)).map((name) => `--exclude-table-data=auth.${name}`);
}

export function dumpArgs({ dbUrl, dumpPath, snapshotId, exclusions }) {
  return [
    dbUrl,
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    `--snapshot=${snapshotId}`,
    '--schema=public',
    '--schema=auth',
    '--schema=supabase_migrations',
    // من غير العلم ده pg_dump بيمشي بـrow_security=off، وأي دور من غير BYPASSRLS
    // بيفشل على أول جدول عليه RLS (مراجعة ميوز). الفحص اللي في backup.mjs
    // بيضمن إن كل جدول عليه RLS عنده سياسة لـbackup_role قبل الـdump، فالمرور
    // بالسياسات مش بيسقط صفوف.
    '--enable-row-security',
    ...exclusions,
    '-f',
    dumpPath,
  ];
}

// الأمر اللي بيتسجل في المانيفست هو اللي اتنفّذ فعلاً، بالاستثناءات بتاعته، من
// غير رابط الداتابيز (فيه باسورد) ومن غير مسار الملف.
export function dumpCommand(args, { dbUrl, dumpPath }) {
  return ['pg_dump', ...args].map((a) => (a === dbUrl ? '<db-url>' : a === dumpPath ? '<out>' : a)).join(' ');
}
