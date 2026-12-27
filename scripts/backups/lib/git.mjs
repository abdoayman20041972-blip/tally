// ريبو التطبيق: مصدر الحقيقة لاسم ملف الترحيل ولمين الكوميت اللي أضافه.
//
// المانيفست بيسجل كوميت التطبيق اللي السكيما بقت عليه. الوصول ليه من غير توكن:
// الريبو عام، والـclone بـ--filter=blob:none بيجيب الكوميتات والأشجار كلها
// (فـgit log -- path شغال) من غير ما ينزّل تاريخ الملفات كله.

import { run } from './exec.mjs';

const MIGRATIONS_DIR = 'supabase/migrations';

export async function ensureAppRepo({ dir, url, ref = 'main' }) {
  if (ref === 'HEAD' || dir === '.' || dir === '') return dir;
  const probe = await run('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], {
    allowFailure: true,
    quiet: true,
  });
  if (probe.code !== 0) {
    await run('git', ['clone', '--filter=blob:none', '--no-checkout', url, dir]);
  }
  await run('git', ['-C', dir, 'fetch', '--quiet', 'origin', `${ref}:refs/remotes/origin/${ref}`]);
  return dir;
}

export async function appHead(dir, ref = 'main') {
  // HEAD: الشجرة اللي الـworkflow واقف عليها (الريبو نفسه). غير كده: فرع على
  // origin (ريبو التطبيق من برّه، زي لما السكربتات بتشتغل من ريبو تاني).
  const target = ref === 'HEAD' ? 'HEAD' : `refs/remotes/origin/${ref}`;
  const { stdout } = await run('git', ['-C', dir, 'rev-parse', target], { quiet: true });
  return stdout.trim();
}

export async function resolveAppCommit(dir, migrationFile, atCommit = null) {
  const args = atCommit
    ? ['-C', dir, 'show', '-s', '--format=%H%x1f%cI%x1f%s', atCommit]
    : ['-C', dir, 'log', '-1', '--format=%H%x1f%cI%x1f%s', '--', `${MIGRATIONS_DIR}/${migrationFile}`];
  const { stdout } = await run('git', args, { quiet: true });
  const line = stdout.trim();
  if (!line) return null;
  const [commit, committedAt, subject] = line.split('\x1f');
  return { commit, committedAt, subject };
}

// الكوميت اللي الاستعادة هتـcheckout عليه: شجرته لازم تحتوي **كل** الترحيلات
// المطبقة **وبس** — مش بس آخر ملف لمسه، ومش «فيه كل المطبقة وزود».
//
// السبب (المراجعة الموحّدة، ع-2): `resolveAppCommitForLedger` كان بيتأكد إن كل
// ترحيل مطبّق موجود وإن آخر ملف أبجديًا هو الرأس، وما كانش بيتحقق من غياب ملفات
// ترحيل إضافية غير مطبقة في الوسط. الفروع غير المدموجة بتاخد أرقامًا أقل من
// 0080 (0055-0079)، فبمجرد ما فرع منها يتدمج في الشجرة، الكوميت بيبقى فيه ترحيل
// غير مطبّق رقمه أقل من الرأس، والفحص القديم بيعدّيه. بعدين إجراء الاستعادة
// الحرفي (`git checkout <app.commit> && supabase db push`) بيطبّق ترحيلة زيادة
// وتفشل مقارنة سجل الترحيلات أو تتغير السكيما قبل تحميل البيانات.
//
// الشرط بقى تساوي المجموعتين: نفس العدد، ونفس الأسماء، وبنفس الترتيب.
export async function resolveAppCommitForLedger(dir, appliedNames, { limit = 200, head = null } = {}) {
  const { stdout } = await run(
    'git',
    ['-C', dir, 'log', `-${limit}`, '--format=%H', '--', `${MIGRATIONS_DIR}/`],
    { quiet: true },
  );
  const commits = stdout.split('\n').map((l) => l.trim()).filter(Boolean);
  const applied = [...appliedNames].sort();
  for (const commit of commits) {
    const files = await migrationFilesAt(dir, commit);
    if (files.length !== applied.length) continue;
    if (!applied.every((n, i) => files[i] === n)) continue;
    // الرأس شرط زايد للتأكيد: تساوي المجموعتين بيفرضه، لكن الشرط الصريح بيمنع
    // أي التباس لو الأسماء اتغيرت في المستقبل.
    if (head && files[files.length - 1] !== head) continue;
    return commit;
  }
  return null;
}

// بصمة محتوى كل ملف ترحيل في الكوميت (blob sha من git نفسه): بتخلي
// «نفس أسماء الملفات» مش كفاية لو محتوى ملف اتغيّر في مكانه.
export async function migrationFileFingerprints(dir, commit) {
  const { stdout } = await run(
    'git',
    ['-C', dir, 'ls-tree', commit, `${MIGRATIONS_DIR}/`],
    { quiet: true },
  );
  return stdout
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [meta, file] = line.split('\t');
      const [, type, sha] = meta.split(/\s+/);
      return { file: (file ?? '').slice(`${MIGRATIONS_DIR}/`.length), type, blob: sha };
    })
    .filter((r) => r.file.endsWith('.sql'))
    .sort((a, b) => a.file.localeCompare(b.file));
}

export async function migrationFilesAt(dir, commit) {
  const { stdout } = await run('git', ['-C', dir, 'ls-tree', '--name-only', commit, `${MIGRATIONS_DIR}/`], {
    quiet: true,
  });
  return stdout
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.endsWith('.sql'))
    .map((l) => l.slice(`${MIGRATIONS_DIR}/`.length))
    .sort();
}

export async function showFile(dir, commit, path) {
  const { stdout } = await run('git', ['-C', dir, 'show', `${commit}:${path}`], { quiet: true });
  return stdout;
}
