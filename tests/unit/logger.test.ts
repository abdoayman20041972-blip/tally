import { beforeEach, describe, expect, it } from 'vitest';
import { clearLog, describe as describeError, readLog, logError } from '../../src/infra/logger';
import { limits } from '../../src/infra/config';
import { APP_VERSION } from '../../src/infra/version';

describe('logger (خطة 13.2)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearLog();
  });

  it('بيسجل الخطأ بمنطقة ورسالة', () => {
    logError('sale', new Error('boom'));
    const rows = readLog();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.area).toBe('sale');
    expect(rows[0]?.message).toContain('boom');
  });

  it('بيكتب إصدار التطبيق مع كل صف (1 يناير 2027)', () => {
    const row = logError('sale', new Error('boom'));
    expect(row.version).toBe(APP_VERSION);
    expect(readLog()[0]?.version).toBe(APP_VERSION);
  });

  it('بيمسح المفاتيح الحساسة من الكائنات', () => {
    const { message } = describeError({ password: 'secret', pin: '1234', note: 'ok' });
    expect(message).not.toContain('secret');
    expect(message).not.toContain('1234');
    expect(message).toContain('[redacted]');
  });

  it('بينضّف JWT والتوكنات من نص الرسالة والـ stack', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVPmB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const { message, stack } = describeError(
      new Error(`failed with ${jwt} apikey=sb_secret_abcdef123`),
    );
    expect(message).not.toContain(jwt);
    expect(message).not.toContain('sb_secret_abcdef123');
    expect(message).toContain('[redacted');
    expect(stack).not.toContain(jwt);
  });

  it('أكواد Postgres التشخيصية بتفضل في الرسالة', () => {
    const { message } = describeError({ code: '23505', message: 'duplicate key value' });
    expect(message).toContain('23505');
    expect(message).toContain('duplicate key value');
  });

  it('readLog بيتجاهل الصفوف المش مظبوطة في التخزين', () => {
    localStorage.setItem(
      'tally.error_log.v1',
      JSON.stringify([
        { id: 'a', at: 'now', level: 'error', area: 'sale', message: 'm', stack: '' },
        { id: 'b', level: 'error' },
        'nonsense',
        null,
        { id: 'c', at: 'now', level: 'weird', area: 'x', message: 'm', stack: '' },
      ]),
    );
    const rows = readLog();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe('a');
  });

  it('readLog بينضّف التوكنات حتى في صفوف قديمة اتخزنت قبل الإصلاح', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop';
    localStorage.setItem(
      'tally.error_log.v1',
      JSON.stringify([
        { id: 'a', at: 'now', level: 'error', area: 'sale', message: `boom ${jwt}`, stack: '' },
      ]),
    );
    const rows = readLog();
    expect(rows[0]?.message).not.toContain(jwt);
    expect(rows[0]?.message).toContain('[redacted');
  });

  it('بيحتفظ بآخر 500 صف بس', () => {
    // بنحط 500 صف جاهزين بدل 525 كتابة (الاختبار كان بياخد ~5 ثواني في الـCI).
    const seeded = Array.from({ length: limits.errorLogRows }, (_, index) => ({
      id: `seed-${index}`,
      at: new Date().toISOString(),
      level: 'error',
      area: 'seed',
      message: `e${index}`,
      stack: '',
    }));
    localStorage.setItem('tally.error_log.v1', JSON.stringify(seeded));
    logError('loop', new Error('one more'));
    const rows = readLog();
    expect(rows).toHaveLength(limits.errorLogRows);
    expect(rows[0]?.message).toBe('one more');
  });

  it('بيقص الرسالة والـ stack', () => {
    const long = 'x'.repeat(5000);
    const { message, stack } = describeError(new Error(long));
    expect(message.length).toBeLessThanOrEqual(limits.errorMessageMax);
    expect(stack.length).toBeLessThanOrEqual(limits.errorStackMax);
  });
});
