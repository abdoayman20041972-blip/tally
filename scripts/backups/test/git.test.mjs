// اختيار كوميت التطبيق اللي الاستعادة بتـcheckout عليه.
//
// الاختبار بيبني ريبو git حقيقي في مجلد مؤقت: الحالة اللي اتقفلت (المراجعة
// الموحّدة، ع-2) هي كوميت شجرته فيها كل الترحيلات المطبقة **وزيادة** ترحيل من
// فرع تاني لسه ما اتطبقش ورقمه أقل من الرأس. الفحص القديم كان بيقبله.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resolveAppCommitForLedger } from '../lib/git.mjs';

const DIR = 'supabase/migrations';

function git(dir, ...args) {
  return execFileSync(
    'git',
    ['-C', dir, '-c', 'user.name=test', '-c', 'user.email=test@example.com', ...args],
    { encoding: 'utf8' },
  ).trim();
}

async function initRepo() {
  const dir = await mkdtemp(path.join(tmpdir(), 'tally-git-'));
  await mkdir(path.join(dir, DIR), { recursive: true });
  git(dir, 'init', '-q');
  return dir;
}

async function commitFiles(dir, files, message) {
  for (const file of files) await writeFile(path.join(dir, DIR, file), `-- ${file}\n`);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

test('كوميت فيه ترحيل غير مطبّق برقم أقل بيرجع null (مش بيتقبل)', async () => {
  const dir = await initRepo();
  try {
    await commitFiles(dir, ['0001_schema.sql', '0002_more.sql'], 'phase 1');
    await commitFiles(dir, ['0003_parallel.sql'], 'parallel branch');
    const top = await commitFiles(dir, ['0080_a.sql', '0081_b.sql', '0082_c.sql'], '7a');
    const applied = ['0001_schema.sql', '0002_more.sql', '0080_a.sql', '0081_b.sql', '0082_c.sql'];
    // الكوميت الأعلى فيه كل المطبقة + 0003 (غير مطبّق، رقمه أقل من 0080).
    assert.equal(await resolveAppCommitForLedger(dir, applied, { head: '0082_c.sql' }), null);
    assert.equal(await resolveAppCommitForLedger(dir, applied), null);
    assert.equal(git(dir, 'rev-parse', 'HEAD'), top);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('كوميت شجرته بتساوي الترحيلات المطبقة بالظبط بيتقبل', async () => {
  const dir = await initRepo();
  try {
    await commitFiles(dir, ['0001_schema.sql', '0002_more.sql'], 'phase 1');
    // فرع متوازي: كوميت مشترك في التاريخ لكن شجرته مختلفة.
    git(dir, 'checkout', '-q', '-b', 'parallel');
    await commitFiles(dir, ['0003_parallel.sql'], 'parallel branch');
    git(dir, 'checkout', '-q', 'master');
    const exact = await commitFiles(dir, ['0080_a.sql', '0081_b.sql', '0082_c.sql'], '7a');
    const applied = ['0001_schema.sql', '0002_more.sql', '0080_a.sql', '0081_b.sql', '0082_c.sql'];
    assert.equal(await resolveAppCommitForLedger(dir, applied, { head: '0082_c.sql' }), exact);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('ترحيل مطبّق ناقص من الشجرة بيرجع null', async () => {
  const dir = await initRepo();
  try {
    await commitFiles(dir, ['0001_schema.sql'], 'phase 1');
    const applied = ['0001_schema.sql', '0002_more.sql'];
    assert.equal(await resolveAppCommitForLedger(dir, applied), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
