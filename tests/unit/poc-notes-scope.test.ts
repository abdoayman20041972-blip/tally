import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * حارس انحدار لبند حرج (الجولة 0): سياسات poc_notes لازم تفضل مربوطة بـshop_id
 * اللي جاي من app_metadata في الـJWT. الاختبار بيقرا **كل** الـmigrations مش
 * الملفين المعروفين بس، فأي migration جديد يفتح السياسة بيرجع أحمر فوراً.
 */
const migrationsDir = path.resolve('supabase/migrations');

function migrationFiles(): string[] {
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => path.join(migrationsDir, name));
}

const claim = "shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')";

describe('نطاق poc_notes بالمحل', () => {
  it('كل سياسة على poc_notes في أي migration بتتحقق من shop_id', () => {
    const offenders: string[] = [];
    for (const file of migrationFiles()) {
      const source = fs.readFileSync(file, 'utf8');
      for (const match of source.matchAll(/create policy[\s\S]*?on public\.poc_notes[\s\S]*?;/gi)) {
        const statement = match[0];
        if (!statement.includes(claim)) {
          offenders.push(`${path.basename(file)}: ${statement.replace(/\s+/g, ' ').slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('مفيش سياسة مفتوحة على poc_notes في أي migration', () => {
    const offenders = migrationFiles().filter((file) =>
      /on public\.poc_notes[^;]*(using|with check)\s*\(\s*true\s*\)/i.test(
        fs.readFileSync(file, 'utf8'),
      ),
    );
    expect(offenders).toEqual([]);
  });
});
