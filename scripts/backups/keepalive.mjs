#!/usr/bin/env node
// النبض. مصدرين، ولكل واحد طريقه، والنتيجة بتتسجل في service_pings بدور
// ping_role — الدور ده بينفّذ `record_service_ping` بس (0081)، ومش بيقرا ولا
// بيكتب أي جدول.

import { requireEnv } from './lib/config.mjs';
import { log, redact, registerSecret } from './lib/exec.mjs';
import { query, quoteLiteral } from './lib/pg.mjs';

const argv = process.argv.slice(2);
const sourceIndex = argv.indexOf('--source');
const source = sourceIndex === -1 ? 'supabase' : argv[sourceIndex + 1];

async function pingSupabase() {
  const url = requireEnv('SUPABASE_URL').replace(/\/$/, '');
  const key = requireEnv('SUPABASE_ANON_KEY');
  registerSecret(key);
  const results = [];
  for (let i = 1; i <= 3; i += 1) {
    try {
      const res = await fetch(`${url}/rest/v1/rpc/keepalive_ping`, {
        method: 'POST',
        headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(20_000),
      });
      const text = await res.text();
      results.push({ ok: res.ok, status: res.status, detail: text.slice(0, 120) });
    } catch (e) {
      results.push({ ok: false, status: 0, detail: redact(e.message).slice(0, 120) });
    }
  }
  const ok = results.every((r) => r.ok);
  return { ok, detail: `3 pings: ${results.map((r) => r.status).join(',')}` };
}

async function pingPowerSync() {
  // فحص وصول: أي رد HTTP معناه إن الخدمة ردّت. اللي مش بيثبته: إن المشروع
  // ما اتقفلش لعدم نشاط عميل — البند ده مسجل في DEBT.md في التطبيق.
  const url = requireEnv('POWERSYNC_URL');
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(20_000) });
    // أي رد مش 2xx مش نبض: 404/500 معناها الخدمة مش شغالة، وتسجيلها ok=true
    // بيخلي النبض يعدّي على خدمة واقفة.
    return { ok: res.ok, detail: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: redact(e.message).slice(0, 200) };
  }
}

async function record(ok, detail) {
  const dbUrl = requireEnv('PING_DB_URL');
  // لكل مصدر توكنه: provision بيزرع هاش ping_token لمصدر supabase وهاش
  // ping_token_ps لمصدر powersync، وrecord_service_ping بيقارن التوكن بهاش
  // المصدر اللي جاي في الوسيط الأول. توكن واحد للاتنين = نبض PowerSync فاشل.
  const token = requireEnv(source === 'powersync' ? 'PING_TOKEN_PS' : 'PING_TOKEN');
  registerSecret(token);
  registerSecret(dbUrl);
  await query(
    dbUrl,
    `select public.record_service_ping(${quoteLiteral(source)}, ${quoteLiteral(token)}, ${ok}, ${quoteLiteral(detail)})`,
  );
  log(`keepalive: recorded ${source} ok=${ok} (${detail})`);
}

const SOURCES = ['supabase', 'powersync'];

async function main() {
  // المصدر بيتفحص قبل أي شبكة: `--source غلط` كان بينفّذ نبض PowerSync الأول
  // وبعدين يرفض (المراجعة الموحّدة، ل-10).
  if (!SOURCES.includes(source)) {
    throw new Error(`unknown ping source "${source}" (expected one of ${SOURCES.join(', ')})`);
  }
  const result = source === 'supabase' ? await pingSupabase() : await pingPowerSync();
  await record(result.ok, result.detail);
  if (!result.ok) {
    log(`keepalive: ${source} FAILED (${result.detail})`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  log(`keepalive: FAILED ${redact(error?.message ?? error)}`);
  process.exitCode = 1;
});
