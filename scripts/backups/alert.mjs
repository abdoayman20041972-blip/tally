#!/usr/bin/env node
// إشعار فشل من جوه الـworkflow: issue واحدة موسومة backup-alert.
// لو التوكن مش متاح، بنقولها في اللوج وبنسيب الفشل الأصلي زي ما هو (مش بنخفي
// فشل بـexit 0).

import { log, redact } from './lib/exec.mjs';
import { gh } from './lib/gh.mjs';

const LABEL = 'backup-alert';

async function main() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.BACKUP_REPO || process.env.GITHUB_REPOSITORY;
  const runUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : null;
  if (!token || !repo) {
    log('alert: no GITHUB_TOKEN/BACKUP_REPO — cannot open an issue');
    return;
  }
  const client = gh({ token, repo });
  const open = (await client.listIssues({ labels: LABEL, state: 'open' })).filter((i) => !i.pull_request);
  const body = [
    'تشغيل النسخة الاحتياطية فشل.',
    runUrl ? `الـrun: ${runUrl}` : null,
    'اللوج في صفحة الـrun (والأسرار متنقية من أي رسالة).',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (open.length) {
    await client.commentIssue(open[0].number, body);
    log(`alert: commented on issue #${open[0].number}`);
    return;
  }
  const issue = await client.openIssue({ title: 'نسخ احتياطي: التشغيل فشل', body, labels: [LABEL] });
  log(`alert: opened issue #${issue.number}`);
}

main().catch((error) => {
  log(`alert: could not report (${redact(error?.message ?? error)})`);
});
