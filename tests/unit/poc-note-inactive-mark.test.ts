import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NotesCard } from '../../src/features/poc/NotesCard';
import { writtenWhileInactive } from '../../src/features/poc/note-marker';
import type { PocNote } from '../../src/data/repos/poc-notes';
import { formatNoteTime } from '../../src/features/poc/note-time';

/**
 * قرار عبده (بند 20): النص اللي بيتكتب والحساب موقوف/مشال بيتحفظ، وبيتعلّم
 * بنقطة حمراء جنب التوقيت من ناحية الكلام. العلامة بتيجي من العمود المتزامن
 * `written_while_inactive` (0026) — مش محسوبة في الواجهة.
 */
const FLAGGED: PocNote = {
  id: 'n1',
  body: 'نص اتكتب والحساب موقوف',
  created_at: '2026-12-23T19:05:00Z',
  written_while_inactive: 1,
};

const NORMAL: PocNote = {
  id: 'n2',
  body: 'نص عادي',
  created_at: '2026-12-23T19:07:00Z',
  written_while_inactive: 0,
};

function render(notes: PocNote[]): string {
  return renderToStaticMarkup(
    createElement(NotesCard, {
      notes,
      body: '',
      onBodyChange: () => undefined,
      onAdd: () => undefined,
    }),
  );
}

describe('علامة الكتابة والحساب مش نشط', () => {
  it('1 = علامة، و0 = مفيش', () => {
    expect(writtenWhileInactive(FLAGGED)).toBe(true);
    expect(writtenWhileInactive(NORMAL)).toBe(false);
  });

  it('بتقبل boolean كمان (صف لسه في الذاكرة من رد PostgREST)', () => {
    const asBoolean = (value: boolean) => ({ written_while_inactive: value as unknown as number });
    expect(writtenWhileInactive(asBoolean(true))).toBe(true);
    expect(writtenWhileInactive(asBoolean(false))).toBe(false);
  });

  it('القيمة المش معروفة مش علامة', () => {
    const missing = { written_while_inactive: undefined as unknown as number };
    expect(writtenWhileInactive(missing)).toBe(false);
  });

  it('صف عليه علامة بيظهر بنقطة واحدة، والصف العادي من غيرها', () => {
    const html = render([FLAGGED, NORMAL]);
    expect(html.match(/list__inactive-dot/g) ?? []).toHaveLength(1);
  });

  it('النقطة جوه خلية الوقت نفسها (جنب التوقيت، على نفس السطر)', () => {
    const html = render([FLAGGED]);
    const timeCell = html.indexOf('list__time');
    const dot = html.indexOf('list__inactive-dot');
    // الوقت المعروض بيتحسب بتوقيت الجهاز، فبنقارن باللي الدالة بترجّعه مش برقم ثابت.
    const time = html.indexOf(formatNoteTime(FLAGGED.created_at) ?? FLAGGED.created_at);
    expect(timeCell).toBeGreaterThan(-1);
    expect(dot).toBeGreaterThan(timeCell);
    expect(time).toBeGreaterThan(dot);
    // مفيش عنصر تاني بينهم: النقطة أول حاجة في خلية الوقت.
    expect(html.slice(timeCell, dot)).not.toContain('list__body');
  });

  it('الوصف بيتقرا لقارئ الشاشة (النقطة لوحدها مش مفهومة)', () => {
    const html = render([FLAGGED]);
    expect(html).toContain('aria-label="اتكتبت والحساب موقوف أو مشال"');
    expect(html).toContain('role="img"');
  });

  it('الصفوف العادية لوحدها: مفيش نقطة خالص', () => {
    const html = render([NORMAL]);
    expect(html).not.toContain('list__inactive-dot');
  });
});
