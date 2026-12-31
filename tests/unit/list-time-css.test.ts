import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * عيب تنسيق شافه عبده على التليفون: خلية الوقت كانت تتقسم سطرين («05:55» وتحتها «م»)
 * لما النص يطول. الوقت لازم يفضل سطر واحد، والنص هو اللي ياخد المساحة.
 */
const css = readFileSync(join(process.cwd(), 'src/styles/panels.css'), 'utf8');
const card = readFileSync(join(process.cwd(), 'src/features/poc/NotesCard.tsx'), 'utf8');

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} مش موجود في panels.css`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('تنسيق وقت النص في القايمة', () => {
  it('خلية الوقت ما بتتقسمش على سطرين', () => {
    const rule = block('.list__time');
    expect(rule).toContain('white-space: nowrap');
    expect(rule).toContain('flex-shrink: 0');
  });

  it('النص هو اللي بياخد المساحة ويتقصّر', () => {
    const rule = block('.list__body');
    expect(rule).toContain('min-width: 0');
  });

  it('الكارت بيستخدم الكلاسين فعلاً', () => {
    expect(card).toContain('className="list__body"');
    expect(card).toContain('list__time');
  });
});
