#!/usr/bin/env node
// تنفيذ التقليم على GitHub Releases.
//
// بيتشغّل بعد نجاح النسخة والتحقق والرفع، في نفس الـworkflow. القفل: مجموعة
// `backup-daily` على مستوى الوظيفة، ولو القاعدة متاحة كمان قفل advisory في
// القاعدة (تشغيلين متوازيين مش بيقروا نفس اللقطة).
//
// الحذف: الـRelease والتاج مع بعض، وإلا التاج بيفضل يتيم. والحجر (نسخة بلا
// مانيفست) بيتعلّم على أصوله `quarantine` وبيتكتب في تقرير على فرع `reports`
// في ريبو النسخ، وبعد 90 يوم بيتحدد للحذف اليدوي بس.

import { loadConfig } from './lib/config.mjs';
import { assertNoSecretInLog, log } from './lib/exec.mjs';
import { gh } from './lib/gh.mjs';
import { openSession } from './lib/pg.mjs';
import { planPrune, quarantineDue, quarantineReport } from './lib/prune-rules.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const reportQuarantine = args.has('--quarantine-report');
const REPORT_BRANCH = 'reports';
const REPORT_PATH = 'quarantine-report.md';

// إعادة الحساب بعد الحذف بتقرا الـAPI، والـAPI بيتأخر لحظات في عكس الحذف.
// المحاولة الواحدة كانت بتطلع «prune is not idempotent» على تشغيل سليم (ل-10)،
// والحلقة القديمة ما كانتش بتلف أصلاً: `attempt === 1` كانت بترجع على طول
// (مراجعة ميوز). الإعادة بقت حوالين القرا نفسه.
async function relistUntilStable(client) {
  let releases = await client.listReleases();
  for (let attempt = 1; attempt <= 2 && planPrune(releases).remove.length; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000).unref?.());
    releases = await client.listReleases();
  }
  return releases;
}

async function markQuarantined(client, releases, plan) {
  const byTag = new Map(releases.map((r) => [r.tag, r]));
  let marked = 0;
  for (const tag of plan.quarantine) {
    for (const asset of byTag.get(tag)?.assets ?? []) {
      if (asset.label === 'quarantine') continue;
      if (!dryRun) await client.labelAsset(asset.id, 'quarantine');
      marked += 1;
    }
  }
  if (marked) log(`prune: labelled ${marked} quarantined asset(s)`);
}

async function writeReport(client, releases, plan, due, deleted) {
  const content = quarantineReport({ plan, due, releases, deleted });
  if (dryRun) {
    log(`prune: quarantine report (dry run, not uploaded)\n${content}`);
    return;
  }
  await client.putFileOnBranch({
    branch: REPORT_BRANCH,
    filePath: REPORT_PATH,
    content,
    message: `تقرير الحجر ${new Date().toISOString()}`,
  });
  log(`prune: quarantine report written to ${REPORT_BRANCH}/${REPORT_PATH}`);
}

// القفل في القاعدة: مجموعة الـworkflow بتمنع تشغيلين من نفس الـworkflow، لكن
// تشغيل يدوي متوازي مش داخل المجموعة. القفل هنا اختياري (لو الرابط مش متاح
// بنكمل ونقولها في اللوج) لأن التقليم نفسه idempotent.
async function withAdvisoryLock(cfg, fn) {
  if (!cfg.dbUrl) {
    log('prune: no SUPABASE_DB_URL — relying on the workflow concurrency group');
    return fn();
  }
  const session = openSession(cfg.dbUrl);
  try {
    const rows = await session.query("select pg_try_advisory_lock(hashtext('tally-backup-prune'))");
    if (rows[0]?.[0] !== 't') {
      log('prune: another prune holds the advisory lock — skipping this run');
      return undefined;
    }
    return await fn();
  } finally {
    await session.close();
  }
}

async function main() {
  const cfg = loadConfig({ needGithub: true, needAge: false, needDb: false });
  const client = gh({ token: cfg.githubToken, repo: cfg.repo });

  await withAdvisoryLock(cfg, async () => {
    const releases = await client.listReleases();
    log(`prune: ${releases.length} releases in ${cfg.repo}`);

    const plan = planPrune(releases);
    log(`prune: counts ${JSON.stringify(plan.counts)}`);
    if (plan.remove.length) log(`prune: will delete ${plan.remove.join(', ')}`);
    if (plan.quarantine.length) log(`prune: quarantine ${plan.quarantine.join(', ')}`);

    const due = quarantineDue(releases);
    if (reportQuarantine) {
      log(`prune: ${plan.quarantine.length} quarantined, ${due.length} due for manual deletion`);
      for (const d of due) log(`prune: due ${d.tag} (${d.createdAt}) — ${d.reason}`);
    }

    if (dryRun) {
      // في الـdry run مفيش حذف، فالتقرير بيتكتب من الحالة الحالية.
      if (reportQuarantine) await writeReport(client, releases, plan, due, 0);
      log('prune: dry run, nothing deleted');
      return;
    }

    const byTag = new Map(releases.map((r) => [r.tag, r]));
    let deleted = 0;
    for (const tag of plan.remove) {
      const release = byTag.get(tag);
      if (!release) continue;
      await client.deleteRelease(release.id);
      const tagResult = await client.deleteTag(tag);
      deleted += 1;
      log(`prune: deleted release ${tag} (tag ${tagResult.deleted ? 'deleted' : `left: ${tagResult.status}`})`);
    }
    log(`prune: done, ${deleted} deleted`);

    // إعادة الحساب على الواقع بعد الحذف: لو فيه حاجة لسه المفروض تتحذف، ده خلل.
    const after = await relistUntilStable(client);
    const replan = planPrune(after);
    if (replan.remove.length) {
      throw new Error(`prune is not idempotent: ${replan.remove.join(', ')} still planned for deletion`);
    }

    // التقرير بيتكتب بعد الحذف ومن الحالة اللي بعده: تقرير مكتوب قبل الحذف
    // ممكن يوصف واقع ما اتنفذش لو التشغيل وقع في النص (مراجعة ميوز).
    if (reportQuarantine) {
      // بعد ما الحذف نجح، فشل الوسم أو كتابة التقرير ما يفشّلش التشغيل: النسخ
      // اتحذفت فعلاً، والـping اتبعت. بيتسجل كتحذير واضح بدل ما يقلب النتيجة.
      const afterDue = quarantineDue(after);
      try {
        await markQuarantined(client, after, replan);
        await writeReport(client, after, replan, afterDue, deleted);
      } catch (e) {
        log(`prune: WARNING the deletions succeeded but the quarantine report failed (${e.message})`);
      }
    }
  });

  assertNoSecretInLog();
}

main().catch((error) => {
  log(`prune: FAILED ${error?.message ?? error}`);
  process.exitCode = 1;
});
