// تزويد الأدوار: السكربت اللي بيتنفذ مرة واحدة على المشروع الحي (بيتحط فيه
// الباسورد والتوكنات)، والتأكد إن الدورين قادرين على شغلهم بعده.
//
// ليه ده في الـharness (المراجعة الموحّدة، ع-3 و ل-5): `provision-backup-role.sql`
// ما كانش بيتنفذ في CI خالص، و`ping_role` ما كانش بيتختبر. الفحص ده هو اللي
// كان هيمسك `revoke all on schema public from ping_role` من غير `grant usage`:
// الدور كان هيتقفل بـ`permission denied for schema public` أول نبضة بعد أي
// تدوير باسوردات (كل 90 يوم).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/exec.mjs';
import { query, quoteLiteral } from '../lib/pg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'provision-backup-role.sql');

export const PROVISION_PASSWORDS = {
  backup: 'provision-backup-password-0123456789',
  ping: 'provision-ping-password-0123456789',
  // ٧ب: دور مسح `client_errors` — نفس مسار التزويد، باسورد تالت.
  cleanup: 'provision-cleanup-password-0123456789',
};

async function provision(url) {
  await run(
    'psql',
    [
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-d',
      url,
      '-v',
      `pw=${PROVISION_PASSWORDS.backup}`,
      '-v',
      `ping_pw=${PROVISION_PASSWORDS.ping}`,
      '-v',
      `cleanup_pw=${PROVISION_PASSWORDS.cleanup}`,
      '-v',
      'ping_token=seed-ping-token',
      '-v',
      'ping_token_ps=seed-ping-token-ps',
      '-f',
      SCRIPT,
    ],
    { quiet: true, env: { PGOPTIONS: '' } },
  );
  log('harness: provision-backup-role.sql applied');
}

async function privileges(url) {
  const rows = await query(
    url,
    `select
       has_schema_privilege('ping_role', 'public', 'USAGE'),
       has_function_privilege('ping_role', 'public.record_service_ping(text,text,boolean,text)', 'EXECUTE'),
       has_function_privilege('ping_role', 'public.last_service_ping(text)', 'EXECUTE'),
       has_table_privilege('ping_role', 'public.backup_runs', 'SELECT'),
       has_schema_privilege('backup_role', 'public', 'USAGE')`,
    { env: { PGOPTIONS: '' } },
  );
  const [pingUsage, pingRecord, pingRead, pingSelect, backupUsage] = rows[0].map((v) => v === 't');
  const failures = [];
  if (!pingUsage) failures.push('ping_role has no USAGE on schema public');
  if (!pingRecord) failures.push('ping_role cannot execute record_service_ping');
  if (!pingRead) failures.push('ping_role cannot execute last_service_ping');
  if (pingSelect) failures.push('ping_role can read public.backup_runs');
  if (!backupUsage) failures.push('backup_role has no USAGE on schema public');
  if (failures.length) throw new Error(`provisioned roles are not usable: ${failures.join('; ')}`);
  log('harness: provisioned roles carry the privileges the pings need');
}

// الفحص الحقيقي: نداء النبض بدور ping_role نفسه. فحص المنح في الكتالوج مش كفاية
// لو في حاجة تانية (USAGE على السكيما، أو منح PUBLIC الافتراضي) هي اللي شغالة.
async function pingAsPingRole(url) {
  const u = new URL(url);
  u.username = 'ping_role';
  u.password = PROVISION_PASSWORDS.ping;
  const rows = await query(
    u.toString(),
    `select public.record_service_ping('supabase', ${quoteLiteral('seed-ping-token')}, true, 'provision-check')`,
    { env: { PGOPTIONS: '' } },
  );
  if (!rows[0]?.[0]) throw new Error('ping_role could not record a ping');
  const last = await query(
    u.toString(),
    "select public.last_service_ping('supabase')",
    { env: { PGOPTIONS: '' } },
  );
  if (!last[0]?.[0]) throw new Error('ping_role could not read the last ping');
  log('harness: ping_role recorded and read a ping end to end');
}

export async function checkProvisionedRoles(url) {
  await provision(url);
  await privileges(url);
  await pingAsPingRole(url);
}
