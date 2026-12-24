#!/usr/bin/env node
// بينج healthchecks.io: آخر خطوة في الـworkflow، بعد النسخة والسجل والتقليم.
// المراقب ده هو اللي بيمسك حالة «GitHub Actions نفسه واقف» (الحد المقبول
// المكتوب في الخطة: الـdeadman بيموت مع المحروس).

import { log, redact, registerSecret } from './lib/exec.mjs';

async function main() {
  const url = process.env.HEALTHCHECK_URL;
  if (!url) {
    log('ping: HEALTHCHECK_URL is not set — skipping (add the secret to enable the external watchdog)');
    return;
  }
  registerSecret(url);
  const res = await fetch(url, { method: 'GET' });
  const text = await res.text();
  if (!res.ok) throw new Error(`healthchecks.io responded ${res.status}: ${text.slice(0, 200)}`);
  log(`ping: healthchecks.io ok (${res.status})`);
}

main().catch((error) => {
  log(`ping: FAILED ${redact(error?.message ?? error)}`);
  process.exitCode = 1;
});
