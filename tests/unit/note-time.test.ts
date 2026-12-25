import { describe, expect, it } from 'vitest';
import { formatNoteTime } from '../../src/features/poc/note-time';

/** نفس اللحظة اللي عبده شافها: 23:43:21 بتوقيت القاهرة = 21:43:21 UTC. */
const NOTE = '2026-12-21T21:43:21.000Z';

describe('وقت النص المعروض', () => {
  it('بيتعرض بتوقيت القاهرة مش UTC', () => {
    expect(formatNoteTime(NOTE, { timeZone: 'Africa/Cairo' })).toBe('11:43 م');
    // ده اللي كان بيظهر غلط قبل الإصلاح (slice من النص الخام = UTC).
    expect(formatNoteTime(NOTE, { timeZone: 'UTC' })).toBe('09:43 م');
  });

  it('الافتراضي بيستخدم توقيت الجهاز', () => {
    const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const expected = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: deviceZone,
    }).format(new Date(NOTE));
    expect(formatNoteTime(NOTE)).toBe(expected);
  });

  it('التنسيق عربي بأرقام لاتينية (قاعدة المشروع بتمنع الأرقام العربية-الهندية)', () => {
    const text = formatNoteTime(NOTE, { timeZone: 'Africa/Cairo' }) ?? '';
    expect(text).toContain('م');
    expect(text).not.toMatch(/[٠-٩]/);
  });

  it('نص مش تاريخ صالح بيرجّع null بدل ما يعرض خراب', () => {
    expect(formatNoteTime('')).toBeNull();
    expect(formatNoteTime('not-a-date')).toBeNull();
  });

  it('الفروق بين المناطق بتظهر صح (توقيت المكان المختار)', () => {
    expect(formatNoteTime(NOTE, { timeZone: 'Europe/London' })).toBe('09:43 م');
    expect(formatNoteTime(NOTE, { timeZone: 'Asia/Riyadh' })).toBe('12:43 ص');
  });
});
