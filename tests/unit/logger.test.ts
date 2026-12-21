import { beforeEach, describe, expect, it } from 'vitest';
import { clearLog, describe as describeError, readLog, logError } from '../../src/infra/logger';
import { limits } from '../../src/infra/config';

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

  it('بيمسح المفاتيح الحساسة من الكائنات', () => {
    const { message } = describeError({ password: 'secret', pin: '1234', note: 'ok' });
    expect(message).not.toContain('secret');
    expect(message).not.toContain('1234');
    expect(message).toContain('[redacted]');
  });

  it('بيحتفظ بآخر 500 صف بس', () => {
    for (let index = 0; index < limits.errorLogRows + 25; index += 1) {
      logError('loop', new Error(`e${index}`));
    }
    expect(readLog()).toHaveLength(limits.errorLogRows);
  });

  it('بيقص الرسالة والـ stack', () => {
    const long = 'x'.repeat(5000);
    const { message, stack } = describeError(new Error(long));
    expect(message.length).toBeLessThanOrEqual(limits.errorMessageMax);
    expect(stack.length).toBeLessThanOrEqual(limits.errorStackMax);
  });
});
