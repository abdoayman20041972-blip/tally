// تنفيذ أوامر خارجية + تنقية أي سر من أي مخرَج.
//
// كل اللي بيتطبع في اللوج بيمر على `log()`، و`log()` بيمسح قيم الأسرار اللي
// اتسجلت في `registerSecret()` قبل ما يكتب حرف. ده اللي بيمنع «سر بيبان في لوج»
// (خطر رقم ٢ في خطة المرحلة ٧): الحماية هنا مسار واحد لكل كتابة، مش تعليمات.

import { spawn } from 'node:child_process';

const secrets = new Set();
const rawLog = [];

export function registerSecret(value) {
  if (typeof value !== 'string' || value.length < 6) return;
  secrets.add(value);
}

export function redact(text) {
  let out = String(text ?? '');
  for (const s of secrets) out = out.split(s).join('***');
  return out;
}

export function log(...parts) {
  const line = parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' ');
  rawLog.push(line);
  process.stdout.write(redact(line) + '\n');
}

// فحص «صفر أسرار في اللوج» (خطة بند ١، القبول). بيفحص النص الخام اللي اتنادى
// على `log()` قبل التنقية: لو سر ظهر في أي رسالة، الـjob بيفشل بدل ما يخرج
// ناجح وهو مسرّب.
export function assertNoSecretInLog() {
  const leaks = [];
  for (const secret of secrets) {
    if (rawLog.some((line) => line.includes(secret))) leaks.push(`${secret.slice(0, 4)}…`);
  }
  if (leaks.length) throw new Error(`a secret reached the log (${leaks.length} value(s))`);
}

export function run(cmd, args, { input, env, allowFailure = false, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (e) => reject(new Error(`${cmd}: ${e.message}`)));
    child.on('close', (code) => {
      const result = { code, stdout, stderr };
      if (!quiet) {
        if (stdout.trim()) log(stdout.trimEnd());
        if (stderr.trim()) log(stderr.trimEnd());
      }
      if (code !== 0 && !allowFailure) {
        const e = new Error(`${cmd} exited ${code}: ${redact(stderr).slice(0, 1500)}`);
        e.result = result;
        reject(e);
        return;
      }
      resolve(result);
    });
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
  });
}
