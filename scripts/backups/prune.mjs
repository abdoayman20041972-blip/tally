#!/usr/bin/env node
// تنفيذ التقليم على GitHub Releases.
//
// بيتشغّل بعد نجاح النسخة والتحقق والرفع، في نفس الـworkflow. القفل على مستوى
// الـworkflow (`concurrency: backups` بلا cancel-in-progress)، ولو فيه تشغيل
// تاني التقليم بيتخطى — مش بيوقف النسخة.
//
// الحذف: الـRelease والتاج مع بعض، وإلا التاج بيفضل يتيم.

import { loadConfig } from './lib/config.mjs';
import { assertNoSecretInLog, log } from './lib/exec.mjs';
import { gh } from './lib/gh.mjs';
import { planPrune, quarantineDue } from './lib/prune-rules.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const reportQuarantine = args.has('--quarantine-report');

async function main() {
  const cfg = loadConfig({ needGithub: true, needAge: false });
  const client = gh({ token: cfg.githubToken, repo: cfg.repo });

  const releases = await client.listReleases();
  log(`prune: ${releases.length} releases in ${cfg.repo}`);

  const plan = planPrune(releases);
  log(`prune: counts ${JSON.stringify(plan.counts)}`);
  if (plan.remove.length) log(`prune: will delete ${plan.remove.join(', ')}`);
  if (plan.quarantine.length) log(`prune: quarantine ${plan.quarantine.join(', ')}`);

  if (reportQuarantine) {
    const due = quarantineDue(releases);
    log(`prune: quarantine report — ${plan.quarantine.length} quarantined, ${due.length} due for manual deletion`);
    for (const d of due) log(`prune: due ${d.tag} (${d.createdAt}) — ${d.reason}`);
  }

  if (dryRun) {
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
  const after = await client.listReleases();
  const replan = planPrune(after);
  if (replan.remove.length) {
    throw new Error(`prune is not idempotent: ${replan.remove.join(', ')} still planned for deletion`);
  }
  assertNoSecretInLog();
}

main().catch((error) => {
  log(`prune: FAILED ${error?.message ?? error}`);
  process.exitCode = 1;
});
