import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** قواعد صارمة (خطة 15.1) بتتفحص آلياً على مجلد src. */
const srcRoot = path.resolve('src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return [full];
  });
}

const files = walk(srcRoot).filter((file) => /\.(ts|tsx|css)$/.test(file));

describe('قواعد الكود', () => {
  it('مفيش لون خارج theme/palette.ts', () => {
    const offenders = files.filter(
      (file) =>
        !file.endsWith(path.join('theme', 'palette.ts')) &&
        !file.endsWith(path.join('theme', 'tokens.ts')) &&
        !file.endsWith(path.join('theme', 'tokens.css')) &&
        /#[0-9a-fA-F]{3,8}\b/.test(fs.readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('مفيش خصائص CSS فيزيائية (RTL)', () => {
    const pattern = /\b(margin|padding|inset)-(left|right)\b|\btext-align:\s*(left|right)\b/;
    const offenders = files.filter((file) => pattern.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('مفيش أرقام عربية (٠-٩) في الكود', () => {
    const offenders = files.filter((file) => /[٠-٩۰-۹]/.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('الواجهة ما بتكلمش قاعدة الجهاز مباشرة (خطة 4.3)', () => {
    const dataDir = path.join('src', 'data');
    const code = files.filter((file) => /\.(ts|tsx)$/.test(file) && !file.includes(dataDir));
    const offenders = code.filter((file) =>
      /\bgetDb\s*\(|\.execute\s*\(|\.getAll\s*\(|\.getOptional\s*\(/.test(
        fs.readFileSync(file, 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });

  it('كل ملف أقل من 300 سطر', () => {
    const offenders = files.filter(
      (file) => fs.readFileSync(file, 'utf8').split('\n').length > 300,
    );
    expect(offenders).toEqual([]);
  });
});
