// الـworkflow جزء من النسخة زي الكود: توصيلة السر الغلط أو job بيشتغل في
// التشغيل التجريبي مش بتتكشفها الاختبارات الوحدوية العادية. الاختبارات دي
// بتقرا الملفين وبتقفل النقطتين اللي اتفتحوا في مراجعة جولة ٤.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const workflowPath = path.join(root, '.github/workflows/backup.yml');
const keepalivePath = path.join(root, 'scripts/backups/keepalive.mjs');

async function read(file) {
  return readFile(file, 'utf8');
}

// بيقسّم الـworkflow لجيوب بأسمائها عشان نختبر كل job لوحده.
function jobs(yaml) {
  const out = {};
  const lines = yaml.split('\n');
  let current = null;
  for (const line of lines) {
    const m = /^ {2}([a-z0-9_-]+):\s*$/.exec(line);
    if (m) {
      current = m[1];
      out[current] = [];
      continue;
    }
    if (current) out[current].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n')]));
}

test('نبض PowerSync بياخد توكنه من PING_TOKEN_PS مش من PING_TOKEN', async () => {
  const yaml = await read(workflowPath);
  const job = jobs(yaml).keepalive;
  assert.ok(job, 'keepalive job مش موجود');
  const step = job.slice(job.indexOf('PowerSync ping'));
  assert.ok(step, 'خطوة PowerSync مش موجودة');
  assert.match(step, /PING_TOKEN_PS: \$\{\{ secrets\.PING_TOKEN_PS \}\}/);
  // توكن supabase في نفس الخطوة = نبض powersync بيفشل من أول تشغيل.
  assert.doesNotMatch(step.split('run:')[0], /PING_TOKEN: \$\{\{ secrets\.PING_TOKEN \}\}/);
});

test('keepalive بيقرا التوكن حسب المصدر', async () => {
  const src = await read(keepalivePath);
  assert.match(src, /source === 'powersync' \? 'PING_TOKEN_PS' : 'PING_TOKEN'/);
});

test('deadman والـkeepalive وissue التنبيه متقفلين في التشغيل التجريبي', async () => {
  const j = jobs(await read(workflowPath));
  for (const name of ['deadman', 'keepalive']) {
    const block = j[name];
    assert.ok(block, `${name} مش موجود`);
    // الشرط ممكن يمتد على أكتر من سطر (`if: >-`)، فالفحص على رأس الوظيفة
    // لحد `steps:` مش على سطر `if:` لوحده.
    const header = block.slice(0, block.indexOf('steps:'));
    assert.match(header, /!inputs\.dry_run/, `${name} بيفتح على dry run`);
  }
  const backup = j.backup;
  const alertIndex = backup.indexOf('Open a backup-alert issue on failure');
  assert.ok(alertIndex > -1, 'خطوة التنبيه مش موجودة');
  const alertStep = backup.slice(alertIndex);
  assert.match(alertStep.split('run:')[0], /failure\(\) && !inputs\.dry_run/);
});

test('dry run بيمنع الرفع والتقليم والبينج وصف backup_runs', async () => {
  const j = jobs(await read(workflowPath));
  const backup = j.backup;
  assert.match(backup, /prune\.mjs[\s\S]*?/, 'prune');
  const pruneStep = backup.slice(backup.indexOf('name: Prune'));
  assert.match(pruneStep.split('run:')[0], /!inputs\.dry_run/);
  const pingStep = backup.slice(backup.indexOf('name: Healthcheck ping'));
  assert.match(pingStep.split('run:')[0], /!inputs\.dry_run/);
});

test('نسخة واحدة في اليوم: كرون النبض ما بيشغّلش نسخة كمان', async () => {
  const yaml = await read(workflowPath);
  const backup = jobs(yaml).backup;
  assert.match(backup, /github\.event\.schedule == '0 2 \* \* \*'/, 'النسخة مربوطة بكرون اليوم');
  assert.doesNotMatch(
    backup.split('runs-on:')[0],
    /github\.event_name == 'schedule' \|\|/,
    'شرط قديم بيشغّل النسخة على أي كرون',
  );
});

test('الـdrill بيتشغّل لما الترحيلات تتغيّر', async () => {
  const yaml = await read(workflowPath);
  const paths = yaml.slice(0, yaml.indexOf('workflow_dispatch:'));
  assert.match(paths, /supabase\/migrations\/\*\*/);
});

test('نبض PowerSync بيفشل على أي رد مش 2xx', async () => {
  const src = await read(keepalivePath);
  const fn = src.slice(src.indexOf('async function pingPowerSync'), src.indexOf('async function record'));
  assert.match(fn, /ok: res\.ok/);
  assert.doesNotMatch(fn, /ok: true/);
});

test('التنبيه بياخد توكن الريبو العام مش توكن النسخ', async () => {
  const yaml = await read(workflowPath);
  const j = jobs(yaml);
  const deadman = j.deadman;
  assert.match(deadman, /ALERT_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/, 'deadman بلا ALERT_TOKEN');
  assert.match(deadman, /ALERT_REPO: \$\{\{ github\.repository \}\}/);
  const backup = j.backup;
  const alertStep = backup.slice(backup.indexOf('Open a backup-alert issue on failure'));
  // خطوة التنبيه بتستخدم توكن الـworkflow نفسه (مش توكن النسخ) على ريبو التطبيق.
  const alertEnv = alertStep.split('run:')[0];
  assert.match(alertEnv, /GITHUB_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/);
  assert.doesNotMatch(alertEnv, /BACKUP_TOKEN/);
});

test('القفل على مستوى الوظيفة: الـdrill مش في نفس مجموعة النسخة اليومية', async () => {
  const yaml = await read(workflowPath);
  // مجموعة على مستوى الـworkflow كانت بتخلي دفعة push تلغي النسخة المعلّقة.
  assert.doesNotMatch(yaml.split('jobs:')[0], /^concurrency:/m, 'لسه فيه قفل على مستوى الـworkflow');
  const j = jobs(yaml);
  assert.match(j.drill, /group: drill-\$\{\{ github\.ref \}\}/);
  assert.match(j.backup, /group: backup-daily/);
  assert.match(j.backup, /cancel-in-progress: false/);
});

test('المراقب كل 6 ساعات، والنسخة اليومية مربوطة بكرونها', async () => {
  const yaml = await read(workflowPath);
  assert.match(yaml, /cron: '0 \*\/6 \* \* \*'/, 'مفيش كرون كل 6 ساعات للمراقب');
  assert.match(jobs(yaml).backup, /github\.event\.schedule == '0 2 \* \* \*'/);
});

test('كرون المراقبة ما بيشغّلش النبض', async () => {
  const job = jobs(await read(workflowPath)).keepalive;
  const cond = job.slice(0, job.indexOf('steps:'));
  assert.match(cond, /github\.event\.schedule == '0 2 \* \* \*'/);
  assert.match(cond, /github\.event\.schedule == '30 5 \* \* 1,4'/);
  assert.doesNotMatch(cond, /github\.event_name == 'schedule' \|\|/);
});

test('نبض PowerSync ممكن يتجرب يدويًا من workflow_dispatch', async () => {
  const yaml = await read(workflowPath);
  assert.match(yaml, /ping_powersync:/, 'مفيش مدخل يدوي لنبض PowerSync');
  const job = jobs(yaml).keepalive;
  const step = job.slice(job.indexOf('PowerSync ping'));
  assert.match(step.split('run:')[0], /workflow_dispatch' && inputs\.ping_powersync/);
});

test('تنبيه فشل التشغيل والـdeadman بتسميتين مختلفتين', async () => {
  const alert = await read(path.join(root, 'scripts/backups/alert.mjs'));
  const deadman = await read(path.join(root, 'scripts/backups/deadman.mjs'));
  const labelOf = (src) => /const LABEL = '([^']+)'/.exec(src)?.[1];
  assert.ok(labelOf(alert), 'مفيش LABEL في alert.mjs');
  assert.ok(labelOf(deadman), 'مفيش LABEL في deadman.mjs');
  assert.notEqual(labelOf(alert), labelOf(deadman), 'نفس التسمية = الـdeadman يقفل تذكرة الفشل');
});
