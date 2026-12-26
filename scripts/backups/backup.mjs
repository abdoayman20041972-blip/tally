#!/usr/bin/env node
// النسخة اليومية: dump واحد على snapshot واحدة، تشفير، مانيفست، رفع، تسجيل.
//
// الترتيب (خطة المرحلة ٧، بند ١ و٣): نسخة → تحقق → رفع → صف backup_runs →
// تقليم (سكربت مستقل) → بينج healthchecks (سكربت مستقل). البينج آخر خطوة خالص،
// فنجاحه معناه إن النسخة والسجل والتقليم كلهم تمام.
//
// الفشل: لو أي خطوة وقعت والقاعدة متاحة، بيتكتب صف `failed` بسبب، والـjob
// بيفشل. لو القاعدة نفسها واقعة مفيش صف — والمراقب الخارجي هو اللي بيمسك الحالة.

import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from './lib/config.mjs';
import { assertNoSecretInLog, log, redact, run } from './lib/exec.mjs';
import { openSnapshot, query } from './lib/pg.mjs';
import { assetName, sha256Hex } from './lib/naming.mjs';
import {
  MANIFEST_FORMAT,
  appliedMigrations,
  assertNoMatviews,
  inventory,
  ledgerHead,
  listScope,
  migrationFileFor,
  sequenceFacts,
  tableFacts,
} from './lib/manifest.mjs';
import {
  appHead,
  ensureAppRepo,
  migrationFileFingerprints,
  migrationFilesAt,
  resolveAppCommit,
  resolveAppCommitForLedger,
} from './lib/git.mjs';
import { gh } from './lib/gh.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const skipUpload = args.has('--skip-upload') || dryRun;
// --skip-upload معناه مفيش نسخة اترفعت: صف success وقتها بيدّعي نسخة مش موجودة.
const skipRecord = args.has('--no-record') || skipUpload;

async function recordRun(cfg, status, tag, error, { required = true } = {}) {
  if (skipRecord) return;
  const err = error ? `'${String(error).replace(/'/g, "''").slice(0, 500)}'` : 'null';
  try {
    await query(cfg.dbUrl, `select public.record_backup_run('${status}', '${tag}', ${err})`);
    log(`backup_runs: recorded ${status}`);
  } catch (e) {
    // التسجيل جزء من النسخة: لو وقع، الـjob بيفشل. صف فشل ما بيفشلش الـjob
    // نفسه (ده اللي بيفشل أصلاً)، والاستثناء الوحيد إن القاعدة مش متاحة.
    log(`backup_runs: could not record ${status} (${redact(e.message)})`);
    if (required && status === 'success') throw e;
  }
}

async function buildManifest(cfg, session, startedAt, dumpPath, dumpCommand) {
  const dump = await readFile(dumpPath);
  const dumpSha256 = sha256Hex(dump);
  log(`backup: dump ${dump.length} bytes sha256=${dumpSha256}`);

  await assertNoMatviews(session);
  const tables = await listScope(session);
  const facts = [];
  for (const t of tables) facts.push(await tableFacts(session, t));
  const sequences = await sequenceFacts(session);

  const ledger = await appliedMigrations(session);
  const inv = await inventory(session);
  const head = ledgerHead(ledger);
  if (!head) throw new Error('supabase_migrations.schema_migrations is empty: cannot identify the schema');

  const headAtBackup = await appHead(cfg.appRepoDir, cfg.appRef);
  const files = await migrationFilesAt(cfg.appRepoDir, headAtBackup);
  const migrationHead = migrationFileFor(head, files);
  if (!migrationHead) {
    throw new Error(`no migration file in the app tree matches ledger head ${head.version}_${head.name}`);
  }

  const appliedNames = ledger.map((r) => `${r.version}_${r.name}.sql`);
  // head: الكوميت لازم تكون شجرته بتنتهي عند رأس النسخة، مش أي كوميت فيه الملفات.
  const commitSha = await resolveAppCommitForLedger(cfg.appRepoDir, appliedNames, { head: migrationHead });
  if (!commitSha) {
    throw new Error(
      `no app commit contains every applied migration (${appliedNames.length}): the schema has no restorable app commit`,
    );
  }
  const app = await resolveAppCommit(cfg.appRepoDir, migrationHead, commitSha);
  if (!app) throw new Error(`no commit in the app repo adds ${migrationHead}: the schema has no app commit`);

  const filesAtCommit = await migrationFilesAt(cfg.appRepoDir, app.commit);
  const missing = appliedNames.filter((n) => !filesAtCommit.includes(n));
  if (missing.length) {
    throw new Error(
      `app commit ${app.commit} does not contain applied migrations: ${missing.join(', ')}`,
    );
  }

  const appFiles = await migrationFileFingerprints(cfg.appRepoDir, app.commit);
  const name = assetName({ at: startedAt, commit: app.commit, dumpSha256 });
  const postgresVersion = (await session.query('show server_version'))[0]?.[0] ?? null;

  return {
    name,
    dumpSha256,
    manifest: {
      format: MANIFEST_FORMAT,
      generated_at: startedAt.toISOString(),
      backup: {
        asset: `${name}.dump.age`,
        tag: name,
        sha256_dump: dumpSha256,
        bytes_dump: dump.length,
        dump_command: dumpCommand,
        scopes: ['public', 'auth (users+identities; sessions/tokens/MFA data excluded)', 'supabase_migrations'],
        // المفتاح العام اللي اتشفّر بيه: مفتاح غلط = نسخة مش قابلة للفك، ولازم
        // يبان في المانيفست مش في ذاكرة حد.
        age_recipient: cfg.ageRecipient,
      },
      source: {
        project_ref: cfg.projectRef || null,
        postgres_version: postgresVersion,
        snapshot: session.snapshotId,
        url: cfg.dbUrlRedacted,
      },
      app: {
        repo: cfg.appRepoUrl,
        ref: cfg.appRef,
        commit: app.commit,
        short: app.commit.slice(0, 7),
        subject: app.subject,
        committed_at: app.committedAt,
        resolved_from: `supabase/migrations/${migrationHead}`,
        head_at_backup: headAtBackup,
        files: appFiles,
      },
      schema: {
        migration_head: migrationHead,
        ledger_head: head,
        applied_migrations: ledger.map((r) => ({ version: r.version, name: r.name })),
        inventory: inv,
        sequences,
      },
      tables: facts,
      restore: {
        ref: app.commit,
        migrations: migrationHead,
        procedure: 'scripts/backups/docs/restore.md',
        hash_format: "sha256(string_agg(row_to_json(t)::text, '|' order by <pk>))",
        session_settings: "TimeZone='UTC', extra_float_digits=0",
      },
    },
  };
}

async function main() {
  const cfg = loadConfig({ needGithub: !skipUpload });
  const startedAt = new Date();
  const work = path.resolve(cfg.workDir);
  await mkdir(work, { recursive: true });

  log(`backup: start ${startedAt.toISOString()}`);
  log(`backup: source ${cfg.dbUrlRedacted}`);

  // 0) ريبو التطبيق لازم يكون متاح قبل أي حاجة: المانيفست بلا كوميت تطبيق =
  //    نسخة مش معروفة السكيما، وده بالظبط اللي الملحق (بند ١) قال عليه.
  await ensureAppRepo({ dir: cfg.appRepoDir, url: cfg.appRepoUrl, ref: cfg.appRef });
  log(`backup: app ${cfg.appRef} head ${await appHead(cfg.appRepoDir, cfg.appRef)}`);

  const session = await openSnapshot(cfg.dbUrl);
  let built;
  let dumpPath;
  try {
    log(`backup: snapshot ${session.snapshotId}`);
    // كل جداول auth ما عدا users وidentities: بياناتها ما بتتحطش في الأرشيف.
    // relkind: جدول عادي أو مقسّم أو matview — أي حاجة ليها بيانات في auth
    // ومش users/identities بتخرج من الأرشيف. جدول مقسّم بيطلع بـ'p'، ولو
    // القايمة اتقصرت على 'r' كان هيدخل بياناته.
    const authTables = (await session.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'auth' and c.relkind in ('r', 'p', 'm') order by 1`,
    )).map(([name]) => name);
    const authDataExclusions = authTables
      .filter((name) => !['users', 'identities'].includes(name))
      .map((name) => `--exclude-table-data=auth.${name}`);
    log(`backup: auth data scope: users + identities (${authDataExclusions.length} other auth tables carry no data)`);

    dumpPath = path.join(work, 'dump.pgcustom');
    await rm(dumpPath, { force: true });
    const dumpArgs = [
        cfg.dbUrl,
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        `--snapshot=${session.snapshotId}`,
        '--schema=public',
        '--schema=auth',
        '--schema=supabase_migrations',
        // بيانات auth: users وidentities بس. القايمة بتتولّد من الكتالوج وقت
        // الـdump، فأي جدول auth جديد بيدخل الاستثناء لوحده بدل ما يتنسى.
        ...authDataExclusions,
        '-f',
        dumpPath,
    ];
    await run('pg_dump', dumpArgs, { quiet: true });
    // الأمر اللي بيتسجل في المانيفست هو اللي اتنفّذ فعلاً، بالاستثناءات بتاعته،
    // من غير رابط الداتابيز (فيه باسورد) ومن غير مسار الملف.
    const dumpCommand = ['pg_dump', ...dumpArgs]
      .map((a) => (a === cfg.dbUrl ? '<db-url>' : a === dumpPath ? '<out>' : a))
      .join(' ');
    built = await buildManifest(cfg, session, startedAt, dumpPath, dumpCommand);
  } finally {
    await session.finish().catch(() => {});
  }

  const { name, dumpSha256, manifest } = built;

  // 3) التشفير: الأرشيف اللي بيطلع من هنا هو اللي بيتخزن.
  const encryptedPath = path.join(work, `${name}.dump.age`);
  await run('age', ['--encrypt', '--recipient', cfg.ageRecipient, '--output', encryptedPath, dumpPath], {
    quiet: true,
  });
  const encrypted = await readFile(encryptedPath);
  manifest.backup.sha256_encrypted = sha256Hex(encrypted);
  manifest.backup.bytes_encrypted = encrypted.length;

  manifest.backup.self_check = cfg.ageIdentity ? 'decrypt+toc+sha256' : 'sha256-only';
  const manifestPath = path.join(work, `${name}.manifest.json`);
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(manifestPath, manifestText);
  const manifestSha256 = sha256Hex(Buffer.from(manifestText, 'utf8'));
  await writeFile(
    path.join(work, `${name}.sha256`),
    `${manifest.backup.sha256_encrypted}  ${name}.dump.age\n${manifestSha256}  ${name}.manifest.json\n`,
  );

  log(`backup: encrypted ${encrypted.length} bytes sha256=${manifest.backup.sha256_encrypted}`);
  log(`backup: manifest ${manifestPath}`);
  log(`backup: tables ${manifest.tables.length}, migration head ${manifest.schema.migration_head}`);
  log(`backup: app commit ${manifest.app.commit} (${manifest.app.short})`);

  // 4) التحقق: لو المفتاح الخاص موجود في الـjob (CI بس)، بنفك ونقارن البصمة
  //    ونتأكد إن الأرشيف سليم. الإنتاج مش بيحط المفتاح الخاص في CI خالص.
  if (cfg.ageIdentity) {
    const decryptedPath = path.join(work, 'decrypted.check');
    await run('age', ['--decrypt', '--identity', cfg.ageIdentity, '--output', decryptedPath, encryptedPath], {
      quiet: true,
    });
    const back = await readFile(decryptedPath);
    if (sha256Hex(back) !== dumpSha256) throw new Error('decrypted dump does not match the recorded sha256');
    const toc = await run('pg_restore', ['-l', decryptedPath], { quiet: true });
    const entries = toc.stdout.split('\n').filter((l) => /^\d+;/.test(l.trim())).length;
    if (entries === 0) throw new Error('the archive has an empty table of contents');
    log(`backup: verified decrypt + archive TOC (${entries} entries)`);
    await rm(decryptedPath, { force: true });
  } else {
    log('backup: AGE_IDENTITY not set — decrypt check skipped (archive covered by its sha256)');
  }

  // 5) الرفع: Release + assets.
  if (!skipUpload) {
    const client = gh({ token: cfg.githubToken, repo: cfg.repo });
    const release = await client.createRelease({
      tag: name,
      name,
      body: [
        `نسخة ${name}`,
        `migration head: ${manifest.schema.migration_head}`,
        `app commit: ${manifest.app.commit}`,
        `tables: ${manifest.tables.length}`,
      ].join('\n'),
    });
    log(`backup: release ${release.id} (${name})`);
    for (const [file, type] of [
      [encryptedPath, 'application/octet-stream'],
      [manifestPath, 'application/json'],
      [path.join(work, `${name}.sha256`), 'text/plain'],
    ]) {
      const bytes = await readFile(file);
      const asset = await client.uploadAsset({
        releaseId: release.id,
        name: path.basename(file),
        bytes,
        contentType: type,
      });
      // رد الرفع نفسه هو الإثبات: الحجم والبصمة اللي GitHub خزّنهم لازم يطابقوا
      // اللي بعتناه، وإلا النسخة مش اللي في إيدينا.
      const localSha = sha256Hex(bytes);
      if (Number(asset?.size) !== bytes.length) {
        throw new Error(`upload of ${path.basename(file)} reports ${asset?.size} bytes, sent ${bytes.length}`);
      }
      if (asset?.digest && asset.digest !== `sha256:${localSha}`) {
        throw new Error(`upload of ${path.basename(file)} reports digest ${asset.digest}, local ${localSha}`);
      }
      log(`backup: uploaded ${path.basename(file)} (${bytes.length} bytes, sha256 ${localSha.slice(0, 12)})`);
    }
  } else {
    log('backup: upload skipped (dry run or --skip-upload)');
  }

  if (dryRun) {
    log('backup: dry run — no backup_runs row written');
  } else {
    await recordRun(cfg, 'success', name, null);
  }
  assertNoSecretInLog();
  log(`backup: done ${name}`);
}

main().catch(async (error) => {
  const message = redact(error?.message ?? String(error));
  log(`backup: FAILED${dryRun ? ' (dry run: nothing was written)' : ''} ${message}`);
  if (dryRun || skipRecord) {
    process.exitCode = 1;
    return;
  }
  try {
    const cfg = loadConfig({ needGithub: false, needAge: false });
    // اسم فشل مطابق للنمط (الدالة بترفض غيره) — مفيش ادعاء تاريخ نسخة هنا.
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    await recordRun(cfg, 'failed', `tally-${stamp}-0000000-000000000000`, message);
  } catch {
    log('backup: could not record the failure row (database unreachable?)');
  }
  process.exitCode = 1;
});
