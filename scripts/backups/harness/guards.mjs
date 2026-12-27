// فروع الرفض في حارس الهدف: كل قاعدة لوحدها على هدف بيسمح بقاعدة واحدة بس تفشل
// — وإلا حذف قاعدة من الكود بيعدّي أخضر لأن قاعدة تانية بترفض. كل حالة بتتأكد
// من نص الرفض كمان: فشل بسبب تاني مش دليل إن القاعدة شغالة.
//
// الفرعين اللي اتضافوا (المراجعة الموحّدة، ل-5): مانيفست بلا
// `source.project_ref`، وهدف مش قادرين نقرا منه ref ومن غير فلاج. كمان بصمة
// dump مش مطابقة (كانت بتتفحص بالكود بس، من غير حالة في الـharness).

import { copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { log, run } from '../lib/exec.mjs';
import { query } from '../lib/pg.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

async function drill({ manifestPath, dumpPath, targetUrl, targetRef, appRepo, args = [] }) {
  return run(
    'node',
    [
      path.join(HERE, '..', 'restore-drill.mjs'),
      '--manifest',
      manifestPath,
      '--dump',
      dumpPath,
      '--target-url',
      targetUrl,
      ...(targetRef ? ['--target-project-ref', targetRef] : []),
      '--app-repo',
      appRepo,
      ...args,
    ],
    { allowFailure: true, quiet: true },
  );
}

export async function runGuardCases({ targetUrl, targetRef, manifestPath, manifest, dumpPath, appRepo, resetTarget }) {
  const guard = async (label, args, { manifestOverride = manifestPath, ref = targetRef, expect } = {}) => {
    const res = await drill({
      manifestPath: manifestOverride,
      dumpPath,
      targetUrl,
      targetRef: ref,
      appRepo,
      args,
    });
    const output = `${res.stdout}\n${res.stderr}`;
    if (res.code === 0) throw new Error(`target guard did not fire: ${label}`);
    if (expect && !output.includes(expect)) {
      throw new Error(`guard fired for the wrong reason (${label}): expected "${expect}"\n${output.slice(-1200)}`);
    }
    log(`harness: guard fired as expected (${label}, exit ${res.code})`);
  };

  // (أ) الهدف غير فاضي: مفيش فلاج، والفلاج بهوية تانية.
  await guard('non-empty target without a flag', [], { expect: 'already has' });
  await guard('non-empty target with the wrong identity', ['--allow-nonempty', 'wrong-ref@wrong_db@0.0.0.0'], {
    expect: '--allow-nonempty was given for',
  });

  // الهوية الصح بتتقرا من الهدف نفسه، مش من نص ثابت.
  const idRow = await query(
    targetUrl,
    "select current_database(), coalesce(inet_server_addr()::text, 'local')",
    { env: { PGOPTIONS: '' } },
  );
  const correctIdentity = `${targetRef}@${idRow[0][0]}@${idRow[0][1]}`;

  // (أ٢) إعادة تشغيل بالهوية الصح على نفس الهدف: لازم تنجح وتصلّح أي عبث —
  // وإلا «الموافقة على الهدف» شكلية.
  const rerun = await drill({
    manifestPath,
    dumpPath,
    targetUrl,
    targetRef,
    appRepo,
    args: ['--allow-nonempty', correctIdentity],
  });
  if (rerun.code !== 0) {
    throw new Error(`re-run with the correct identity failed: the guard is not passable\n${rerun.stdout.slice(-1500)}`);
  }
  log('harness: re-run with the correct identity passed (guard is passable, tamper repaired)');

  // هدف فاضي: القواعد الباقية هي الوحيدة اللي تقدر ترفض.
  await resetTarget();

  // (ب) مانيفست بلا بصمة الـdump.
  const noSha = JSON.parse(JSON.stringify(manifest));
  delete noSha.backup.sha256_dump;
  const noShaPath = path.join(path.dirname(manifestPath), 'manifest-without-sha.json');
  await writeFile(noShaPath, JSON.stringify(noSha));
  await guard('manifest without sha256_dump', [], { manifestOverride: noShaPath, expect: 'sha256_dump' });

  // (ج) مانيفست بلا مصدر: مفيش طريقة نميّز الهدف عن المصدر.
  const noSource = JSON.parse(JSON.stringify(manifest));
  delete noSource.source.project_ref;
  const noSourcePath = path.join(path.dirname(manifestPath), 'manifest-without-source.json');
  await writeFile(noSourcePath, JSON.stringify(noSource));
  await guard('manifest without source.project_ref', [], {
    manifestOverride: noSourcePath,
    expect: 'source project_ref',
  });

  // (د) الهدف هو مشروع المصدر نفسه.
  await guard('target is the backup source project', [], {
    ref: manifest.source.project_ref,
    expect: 'own source project',
  });

  // (هـ) رابط هدف مفيش فيه ref ومن غير فلاج: رفض، مش «نتخطى الفحص».
  const noRefUrl = (() => {
    const u = new URL(targetUrl);
    u.username = 'postgres';
    return u.toString();
  })();
  const noRef = await drill({ manifestPath, dumpPath, targetUrl: noRefUrl, targetRef: null, appRepo });
  if (noRef.code === 0 || !`${noRef.stdout}`.includes('cannot identify the target project')) {
    throw new Error(`a target URL without a project ref was not rejected\n${noRef.stdout.slice(-1200)}`);
  }
  log('harness: guard fired as expected (target URL without a project ref)');

  // (و) بصمة الـdump مش مطابقة للمانيفست.
  const tampered = path.join(path.dirname(manifestPath), 'tampered.dump');
  await copyFile(dumpPath, tampered);
  const bytes = await readFile(tampered);
  bytes[Math.floor(bytes.length / 2)] ^= 0xff;
  await writeFile(tampered, bytes);
  const tamperedRes = await drill({ manifestPath, dumpPath: tampered, targetUrl, targetRef, appRepo });
  if (tamperedRes.code === 0 || !`${tamperedRes.stdout}`.includes('does not match the manifest')) {
    throw new Error('a tampered dump was not rejected by the sha256 guard');
  }
  log('harness: guard fired as expected (tampered dump)');

  // (ز) auth فيه حسابات وpublic فاضي.
  await query(
    targetUrl,
    `insert into auth.users (id, email) values ('e0000000-0000-4000-8000-000000000001', 'stale@test.local')`,
    { env: { PGOPTIONS: '' } },
  );
  await guard('target with auth users but an empty public', [], { expect: 'auth user' });
}
