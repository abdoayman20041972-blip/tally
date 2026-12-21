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

const palettePath = path.join('theme', 'palette.ts');
const tokensTsPath = path.join('theme', 'tokens.ts');
const tokensCssPath = path.join('theme', 'tokens.css');
/** الملفات اللي مسموح فيها بالألوان: الباليت ومولّداته. */
const colorOwners = [palettePath, tokensTsPath, tokensCssPath];

function read(file: string): string {
  return fs.readFileSync(file, 'utf8');
}

function hexes(source: string): string[] {
  return [...source.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((match) => match[0].toLowerCase());
}

describe('قواعد الكود', () => {
  it('مفيش لون خارج theme/palette.ts', () => {
    const offenders = files.filter(
      (file) =>
        !colorOwners.some((owner) => file.endsWith(owner)) &&
        /#[0-9a-fA-F]{3,8}\b/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it('مفيش rgba خارج الباليت ومولّداته', () => {
    const offenders = files.filter(
      (file) => !colorOwners.some((owner) => file.endsWith(owner)) && /rgba?\(/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it('index.html مفيهوش لون مكتوب بإيد (بيتحط من الباليت وقت البناء)', () => {
    const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('كل لون في tokens.css موجود في الباليت', () => {
    const palette = new Set(hexes(read(path.resolve(srcRoot, palettePath))));
    const unknown = hexes(read(path.resolve(srcRoot, tokensCssPath))).filter(
      (hex) => !palette.has(hex),
    );
    expect([...new Set(unknown)]).toEqual([]);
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
    const pattern =
      /\bgetDb\s*\(|\.execute\s*\(|\.getAll\s*\(|\.getOptional\s*\(|\.executeTransaction\s*\(|\.writeTransaction\s*\(|\.watch\s*\(|from\s+['"][^'"]*data\/db['"]/;
    const offenders = code.filter((file) => pattern.test(fs.readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('كل ملف أقل من 300 سطر', () => {
    const offenders = files.filter((file) => read(file).split('\n').length >= 300);
    expect(offenders).toEqual([]);
  });
});
