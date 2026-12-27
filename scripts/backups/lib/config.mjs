// قراءة الإعداد من البيئة مرة واحدة، مع رسالة واضحة لأي سر ناقص.
//
// مفيش قيمة افتراضية لأي سر: الـjob بيفشل ويقول ناقص إيه، بدل ما ينجح وهو مش
// بيعمل حاجة.

import { registerSecret } from './exec.mjs';
import { projectRefFromUrl } from './refs.mjs';

export function requireEnv(name) {
  const v = process.env[name];
  if (!v || !v.trim()) {
    throw new Error(`${name} is not set (add it to the repository secrets; see README)`);
  }
  return v.trim();
}

export function optionalEnv(name, fallback = '') {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : fallback;
}

export function redactDbUrl(url) {
  try {
    const u = new URL(url);
    if (u.password) u.password = '***';
    return u.toString();
  } catch {
    return '<unparsable database url>';
  }
}

export function loadConfig({ needGithub = false, needAge = true, needDb = true } = {}) {
  const dbUrl = needDb ? requireEnv('SUPABASE_DB_URL') : optionalEnv('SUPABASE_DB_URL');
  const password = (() => {
    try {
      return decodeURIComponent(new URL(dbUrl).password ?? '');
    } catch {
      return '';
    }
  })();
  registerSecret(password);
  // الصيغة المرمّزة كمان: اللوج ممكن يطبع الرابط قبل فك الترميز (ل-7).
  registerSecret((() => {
    try {
      return new URL(dbUrl).password ?? '';
    } catch {
      return '';
    }
  })());
  registerSecret(dbUrl);
  // مسار المفتاح الخاص (مش المفتاح نفسه): بيتسجل عشان ما يتطبعش في لوج CI.
  registerSecret(optionalEnv('AGE_IDENTITY'));

  const cfg = {
    dbUrl,
    dbUrlRedacted: redactDbUrl(dbUrl),
    // إلزامي: المانيفست لازم يقول مصدره، وإلا فحص «الاستعادة على المصدر» في
    // restore-drill بيتخطى بصمت.
    projectRef: needDb ? requireEnv('SUPABASE_PROJECT_REF') : optionalEnv('SUPABASE_PROJECT_REF'),
    ageRecipient: needAge ? requireEnv('AGE_PUBLIC_KEY') : optionalEnv('AGE_PUBLIC_KEY'),
    ageIdentity: optionalEnv('AGE_IDENTITY'),
    healthcheckUrl: optionalEnv('HEALTHCHECK_URL'),
    appRepoUrl: optionalEnv('APP_REPO_URL', 'https://github.com/abdoayman20041972-blip/tally.git'),
    appRepoDir: optionalEnv('APP_REPO_DIR', '.app-repo'),
    appRef: optionalEnv('APP_REF', 'main'),
    workDir: optionalEnv('WORK_DIR', 'out'),
  };

  // الـref لازم يطابق اللي في رابط الاتصال: لو اتسجل غلط، المانيفست بيسجل مصدرًا
  // غلط وحارس «الهدف هو المصدر» بيتخطى الحالة الخطيرة (المراجعة الموحّدة، ل-9).
  if (cfg.projectRef && dbUrl) {
    const fromUrl = projectRefFromUrl(dbUrl);
    if (fromUrl && fromUrl !== cfg.projectRef.toLowerCase()) {
      throw new Error(
        `SUPABASE_PROJECT_REF (${cfg.projectRef}) does not match the project ref in SUPABASE_DB_URL (${fromUrl})`,
      );
    }
  }

  if (needGithub) {
    cfg.githubToken = requireEnv('GITHUB_TOKEN');
    cfg.repo = requireEnv('BACKUP_REPO');
    registerSecret(cfg.githubToken);
  } else {
    cfg.githubToken = optionalEnv('GITHUB_TOKEN');
    cfg.repo = optionalEnv('BACKUP_REPO', optionalEnv('GITHUB_REPOSITORY'));
    if (cfg.githubToken) registerSecret(cfg.githubToken);
  }

  return cfg;
}
