import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * حارس الـworkflows (بند منخفض-11): كل action لازم يتثبّت بالـSHA مش بالـtag،
 * والـworkflow لازم يعلن صلاحياته (contents: read على الأقل).
 */
const dir = path.resolve('.github/workflows');
const files = fs
  .readdirSync(dir)
  .filter((name) => name.endsWith('.yml') || name.endsWith('.yaml'))
  .map((name) => path.join(dir, name));

describe('GitHub Actions', () => {
  it('فيه workflows', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const name = path.basename(file);

    it(`${name}: كل uses مثبّت بـSHA كامل`, () => {
      const uses = [...source.matchAll(/uses:\s*(\S+)/g)].map((match) => match[1] as string);
      expect(uses.length).toBeGreaterThan(0);
      const unpinned = uses.filter((ref) => !/@[0-9a-f]{40}$/.test(ref));
      expect(unpinned).toEqual([]);
    });

    it(`${name}: بيعلن صلاحياته`, () => {
      expect(source).toMatch(/^permissions:/m);
    });
  }
});
