#!/usr/bin/env node
// الـdead-man: آخر نسخة وآخر بينج، وإصدار واحد مفتوح للحالة الواحدة.
//
// مصدر الحقيقة للنسخ هو Releases API مش `backup_runs`: لو مشروع Supabase وقف،
// الفحص نفسه هو اللي بيموت، و`backup_runs` جوه القاعدة الواقفة.

import { log, redact, registerSecret } from './lib/exec.mjs';
import { requireEnv, optionalEnv } from './lib/config.mjs';
import { gh } from './lib/gh.mjs';
import { query, quoteLiteral } from './lib/pg.mjs';

const LABEL = 'backup-alert';
const MAX_AGE_HOURS = Number(optionalEnv('MAX_AGE_HOURS', '36'));
const MAX_PING_AGE_HOURS = Number(optionalEnv('MAX_PING_AGE_HOURS', '50'));
const SOURCES = ['supabase', 'powersync'];

function hoursSince(iso) {
  return (Date.now() - new Date(iso).getTime()) / 3_600_000;
}

async function latestBackupAge(client) {
  const releases = await client.listReleases();
  const live = releases.filter((r) => !r.draft);
  if (!live.length) return { ageHours: Infinity, tag: null };
  live.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const newest = live[0];
  return { ageHours: hoursSince(newest.createdAt), tag: newest.tag };
}

async function pingAges() {
  const dbUrl = requireEnv('PING_DB_URL');
  const token = requireEnv('PING_TOKEN');
  registerSecret(token);
  registerSecret(dbUrl);
  const out = {};
  for (const source of SOURCES) {
    const rows = await query(dbUrl, `select public.last_service_ping(${quoteLiteral(source)})`);
    const at = rows[0]?.[0] ?? null;
    out[source] = at ? { at, ageHours: hoursSince(at) } : { at: null, ageHours: Infinity };
  }
  return out;
}

async function main() {
  const token = requireEnv('GITHUB_TOKEN');
  const repo = requireEnv('BACKUP_REPO');
  registerSecret(token);
  const client = gh({ token, repo });

  const problems = [];
  const facts = [];

  const backup = await latestBackupAge(client);
  facts.push(
    backup.tag
      ? `آخر نسخة: ${backup.tag} — عمرها ${backup.ageHours.toFixed(1)} ساعة`
      : 'مفيش أي نسخة في الريبو',
  );
  if (backup.ageHours > MAX_AGE_HOURS) {
    problems.push(
      backup.tag
        ? `آخر نسخة أقدم من ${MAX_AGE_HOURS} ساعة (${backup.ageHours.toFixed(1)} ساعة)`
        : 'مفيش أي نسخة في الريبو',
    );
  }

  let pings = null;
  try {
    pings = await pingAges();
    for (const source of SOURCES) {
      const p = pings[source];
      facts.push(p.at ? `${source}: آخر بينج ${p.at}` : `${source}: مفيش بينج مسجل`);
      if (p.ageHours > MAX_PING_AGE_HOURS) {
        problems.push(
          p.at
            ? `نبض ${source} واقف من ${p.ageHours.toFixed(1)} ساعة`
            : `نبض ${source} مفيش له أي صف`,
        );
      }
    }
  } catch (e) {
    // قراءة القاعدة فشلت: مش بنفشل بصمت — بنفتح issue واحدة بنص واضح.
    problems.push(`ما قدرناش نقرا سجل النبض: ${redact(e.message).slice(0, 200)}`);
    facts.push('سجل النبض: غير مقروء');
  }

  const open = (await client.listIssues({ labels: LABEL, state: 'open' })).filter(
    (i) => !i.pull_request,
  );

  if (problems.length === 0) {
    log('deadman: healthy');
    for (const f of facts) log(`  ${f}`);
    for (const issue of open) {
      await client.closeIssue(issue.number);
      log(`deadman: closed issue #${issue.number}`);
    }
    return;
  }

  log('deadman: PROBLEM');
  for (const p of problems) log(`  - ${p}`);

  if (open.length) {
    const [issue] = open;
    await client.commentIssue(issue.number, `تحديث ${new Date().toISOString()}\n\n${problems.join('\n')}`);
    log(`deadman: commented on issue #${issue.number}`);
    return;
  }

  const issue = await client.openIssue({
    title: `نسخ احتياطي: ${problems[0]}`,
    body: ['## الحالة', ...problems.map((p) => `- ${p}`), '', '## الأرقام', ...facts.map((f) => `- ${f}`), '', 'Issue دي بتتقفل لوحدها أول ما الحالة ترجع.'].join('\n'),
    labels: [LABEL],
  });
  log(`deadman: opened issue #${issue.number}`);
}

main().catch((error) => {
  log(`deadman: FAILED ${redact(error?.message ?? error)}`);
  process.exitCode = 1;
});
