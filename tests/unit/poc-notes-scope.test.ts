import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * حارس انحدار لبند حرج (الجولة 0): سياسات poc_notes لازم تفضل مربوطة بـshop_id
 * اللي جاي من app_metadata في الـJWT. الاختبار ده بيمشي في الـCI مع باقي الاختبارات،
 * فلو حد رجّع using (true) بيرجع أحمر فوراً.
 */
const files = [
  'supabase/migrations/0002_poc_notes.sql',
  'supabase/migrations/0004_poc_notes_shop_scope.sql',
];

const claim = "shop_id = (auth.jwt() -> 'app_metadata' ->> 'shop_id')";

function policies(source: string, name: string): string {
  const start = source.indexOf(`create policy ${name} `);
  expect(start).toBeGreaterThan(-1);
  const end = source.indexOf(';', start);
  return source.slice(start, end);
}

describe('نطاق poc_notes بالمحل', () => {
  for (const file of files) {
    it(`${file}: كل سياسات poc_notes بتتحقق من shop_id`, () => {
      const source = fs.readFileSync(path.resolve(file), 'utf8');
      for (const name of ['poc_notes_read', 'poc_notes_write', 'poc_notes_update']) {
        expect(policies(source, name)).toContain(claim);
      }
    });

    it(`${file}: مفيش سياسة مفتوحة على poc_notes`, () => {
      const source = fs.readFileSync(path.resolve(file), 'utf8');
      expect(source).not.toMatch(/on public\.poc_notes[^;]*(using|with check)\s*\(\s*true\s*\)/i);
    });
  }
});
