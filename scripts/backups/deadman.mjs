#!/usr/bin/env node
// الـdead-man: آخر نسخة وآخر بينج، وإصدار واحد مفتوح للحالة الواحدة.
//
// مصدر الحقيقة للنسخ هو Releases API مش `backup_runs`: لو مشروع Supabase وقف،
// الفحص نفسه هو اللي بيموت، و`backup_runs` جوه القاعدة الواقفة.

import { log, redact, registerSecret } from './lib/exec.mjs';
import { requireEnv, optionalEnv } from './lib/config.mjs';
import { gh } from './lib/gh.mjs';
import { query, quoteLiteral } from './lib/pg.mjs';
import { MIN_MANIFEST_BYTES, TAG_RE } from './lib/naming.mjs';

// التسمية منفصلة عن تسمية `alert.mjs` (المراجعة الموحّدة، ع-4): الاثنان كانوا
// بيستخدموا `backup-alert`، والـdeadman بيشتغل بالتوازي مع النسخة في نفس
// التشغيل — فلو نسخة اليوم فشلت وفتح alert تذكرة، الـdeadman بيقرا نسخة الأمس
// (24 ساعة < 36) ويحكم healthy ويقفل تذكرة الفشل تلقائيًا.
const LABEL = 'backup-deadman';
const MAX_AGE_HOURS = Number(optionalEnv('MAX_AGE_HOURS', '36'));
const MAX_PING_AGE_HOURS = Number(optionalEnv('MAX_PING_AGE_HOURS', '50'));
const SOURCES = ['supabase', 'powersync'];
// PowerSync بينبض مرتين في الأسبوع (الاثنين والخميس) = فجوة ٩٦ ساعة، فحدّه
// لازم يبقى فوقها. Supabase يومي، فحدّه ٥٠ ساعة.
const MAX_PING_AGE = { supabase: 50, powersync: 120 };


function hasAsset(release, name, minSize = 1) {
  return release.assets.some((a) => a.name === name && a.size >= minSize);
}

function hoursSince(iso) {
  return (Date.now() - new Date(iso).getTime()) / 3_600_000;
}

async function latestBackupAge(client) {
  const releases = await client.listReleases();
  // النسخة الحقيقية بس: تاج بالنمط + أصل النسخة + المانيفست. رفع جزئي ما
  // بيصفّرش عدّاد الـ٣٦ ساعة.
  const live = releases.filter(
    (r) =>
      !r.draft &&
      TAG_RE.test(r.tag ?? '') &&
      hasAsset(r, `${r.tag}.dump.age`) &&
      hasAsset(r, `${r.tag}.manifest.json`, MIN_MANIFEST_BYTES) &&
      hasAsset(r, `${r.tag}.sha256`),
  );
  if (!live.length) return { ageHours: Infinity, tag: null };
  // وقت النسخة من التاج نفسه (UTC)، مش من published_at.
  const stampOf = (tag) => {
    const m = /^tally-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(tag);
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  };
  // ترتيب على وقت التاج، والفاصل بين نسختين في نفس الثانية على published_at
  // (المراجعة الموحّدة، ل-12).
  live.sort(
    (a, b) =>
      stampOf(b.tag) - stampOf(a.tag) ||
      new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
  );
  const newest = live[0];
  return { ageHours: (Date.now() - stampOf(newest.tag)) / 3_600_000, tag: newest.tag };
}

async function pingAges() {
  const dbUrl = requireEnv('PING_DB_URL');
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
  // النسخ من الريبو الخاص (BACKUP_TOKEN)، والـissue على الريبو العام اللي
  // بيتقرا. توكن الريبو الخاص مالوش صلاحية على العام، فالتنبيه بياخد توكن
  // الـworkflow نفسه (ALERT_TOKEN = secrets.GITHUB_TOKEN).
  const alertRepo = optionalEnv('ALERT_REPO', repo);
  const alertToken = optionalEnv('ALERT_TOKEN') || (alertRepo === repo ? token : '');
  if (!alertToken) throw new Error('ALERT_TOKEN is required when ALERT_REPO differs from BACKUP_REPO');
  registerSecret(token);
  registerSecret(alertToken);
  const client = gh({ token, repo });
  const alerts = gh({ token: alertToken, repo: alertRepo });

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
      if (p.ageHours > (MAX_PING_AGE[source] ?? MAX_PING_AGE_HOURS)) {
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

  const open = (await alerts.listIssues({ labels: LABEL, state: 'open' })).filter(
    (i) => !i.pull_request,
  );

  if (problems.length === 0) {
    log('deadman: healthy');
    for (const f of facts) log(`  ${f}`);
    for (const issue of open) {
      await alerts.closeIssue(issue.number);
      log(`deadman: closed issue #${issue.number}`);
    }
    return;
  }

  log('deadman: PROBLEM');
  for (const p of problems) log(`  - ${p}`);

  if (open.length) {
    const [issue] = open;
    await alerts.commentIssue(issue.number, `تحديث ${new Date().toISOString()}\n\n${problems.join('\n')}`);
    log(`deadman: commented on issue #${issue.number}`);
    return;
  }

  try {
    await alerts.ensureLabel(LABEL);
  } catch (e) {
    log(`deadman: could not ensure the ${LABEL} label (${redact(e.message)})`);
  }
  const issue = await alerts.openIssue({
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
