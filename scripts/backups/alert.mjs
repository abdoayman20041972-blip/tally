#!/usr/bin/env node
// إشعار فشل من جوه الـworkflow: issue واحدة موسومة backup-alert.
// لو التوكن مش متاح، بنقولها في اللوج وبنسيب الفشل الأصلي زي ما هو (مش بنخفي
// فشل بـexit 0).

import { log, redact, registerSecret } from './lib/exec.mjs';
import { gh } from './lib/gh.mjs';

const LABEL = 'backup-alert';

async function main() {
  // التوكن هنا هو GITHUB_TOKEN بتاع الـworkflow: التنبيه بيتفتح على ريبو
  // التطبيق نفسه، وتوكن النسخ مقصور على ريبو النسخ الخاص.
  const token = process.env.ALERT_TOKEN || process.env.GITHUB_TOKEN;
  // التنبيه بيتفتح على ريبو التطبيق العام (اللي فيه الـworkflow)، مش على ريبو
  // النسخ الخاص — اللي بيتقرا هو اللي بيتنبه.
  const repo = process.env.ALERT_REPO || process.env.GITHUB_REPOSITORY || process.env.BACKUP_REPO;
  const runUrl = process.env.GITHUB_RUN_ID
    ? `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`
    : null;
  if (!token || !repo) {
    log('alert: no GITHUB_TOKEN/BACKUP_REPO — cannot open an issue');
    return;
  }
  registerSecret(token);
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
  // لو الـlabel مش موجود والريبو بيسمح بالإنشاء، بننشئه؛ ولو الإنشاء نفسه فشل
  // بنفتح الـissue بلا label بدل ما التنبيه يضيع.
  let labels = [LABEL];
  try {
    await client.ensureLabel(LABEL);
  } catch (e) {
    labels = [];
    log(`alert: could not ensure the ${LABEL} label (${redact(e.message)}) — opening without it`);
  }
  const issue = await client.openIssue({ title: 'نسخ احتياطي: التشغيل فشل', body, labels });
  log(`alert: opened issue #${issue.number}`);
}

main().catch((error) => {
  log(`alert: could not report (${redact(error?.message ?? error)})`);
});
