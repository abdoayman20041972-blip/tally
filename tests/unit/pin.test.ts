import { describe, expect, it } from 'vitest';
import {
  ATTEMPTS_BEFORE_LOCK,
  CLEAN_ATTEMPTS,
  isLocked,
  lockRemainingSeconds,
  lockoutSeconds,
  normalizeIdle,
  normalizePin,
  ownerResetPin,
  pinLengthRange,
  pinsMatch,
  registerFailure,
  registerSuccess,
  shouldAskForPin,
  validatePin,
} from '../../src/domain/pin';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');

describe('الـPIN: التطبيع والتحقق (خطة 8.4)', () => {
  it('الأرقام العربي بتتحول لـASCII، والمسافات والشرطات بتتشال', () => {
    expect(normalizePin('١٢٣٤')).toBe('1234');
    expect(normalizePin('۱۲۳۴')).toBe('1234');
    expect(normalizePin('12 34')).toBe('1234');
    expect(normalizePin('12-34')).toBe('1234');
    expect(normalizePin('abc')).toBe('');
  });

  it('الكاشير من 4 لـ6، والمالك من 6 لـ8', () => {
    expect(pinLengthRange('cashier')).toEqual({ min: 4, max: 6 });
    expect(pinLengthRange('owner')).toEqual({ min: 6, max: 8 });
  });

  it('الكاشير: 4 و6 مقبولين، 3 و7 مرفوضين', () => {
    expect(validatePin('1234', 'cashier')).toEqual({ ok: true, pin: '1234' });
    expect(validatePin('123456', 'cashier')).toEqual({ ok: true, pin: '123456' });
    expect(validatePin('123', 'cashier')).toEqual({ ok: false, reason: 'too_short' });
    expect(validatePin('1234567', 'cashier')).toEqual({ ok: false, reason: 'too_long' });
  });

  it('المالك: 6 مقبول، 5 مرفوض', () => {
    expect(validatePin('123456', 'owner')).toEqual({ ok: true, pin: '123456' });
    expect(validatePin('12345', 'owner')).toEqual({ ok: false, reason: 'too_short' });
    expect(validatePin('123456789', 'owner')).toEqual({ ok: false, reason: 'too_long' });
  });

  it('الفاضي مرفوض', () => {
    expect(validatePin('   ', 'cashier')).toEqual({ ok: false, reason: 'empty' });
  });

  it('التأكيد لازم يطابق بعد التطبيع', () => {
    expect(pinsMatch('١٢٣٤', '1234')).toBe(true);
    expect(pinsMatch('1234', '1235')).toBe(false);
    expect(pinsMatch('', '')).toBe(false);
  });
});

describe('القفل بعد المحاولات الغلط', () => {
  it('مفيش قفل قبل 5 محاولات', () => {
    for (let wrong = 1; wrong < ATTEMPTS_BEFORE_LOCK; wrong += 1) {
      expect(lockoutSeconds(wrong)).toBe(0);
    }
  });

  it('30 ثانية عند الخامسة، وبعدها بتتضاعف', () => {
    expect(lockoutSeconds(5)).toBe(30);
    expect(lockoutSeconds(6)).toBe(60);
    expect(lockoutSeconds(7)).toBe(120);
  });

  it('القفل ليه سقف 15 دقيقة', () => {
    expect(lockoutSeconds(20)).toBe(900);
  });

  it('التسجيل بيمشي على الحالة', () => {
    let state = { ...CLEAN_ATTEMPTS };
    for (let i = 0; i < 4; i += 1) state = registerFailure(state, NOW);
    expect(state.wrong).toBe(4);
    expect(isLocked(state, NOW)).toBe(false);

    state = registerFailure(state, NOW);
    expect(state.wrong).toBe(5);
    expect(isLocked(state, NOW)).toBe(true);
    expect(lockRemainingSeconds(state, NOW)).toBe(30);
    expect(lockRemainingSeconds(state, NOW + 31_000)).toBe(0);

    expect(registerSuccess()).toEqual(CLEAN_ATTEMPTS);
  });
});

describe('إمتى نطلب الـPIN', () => {
  const base = { hasPin: true, idleMinutes: 15 as const, locked: false };

  it('من غير PIN ما بنطلبش', () => {
    expect(shouldAskForPin({ ...base, hasPin: false, unlockedAt: NOW, now: NOW })).toBe(false);
  });

  it('عند الفتح (لسه ما اتفتحش) بنطلب', () => {
    expect(shouldAskForPin({ ...base, unlockedAt: null, now: NOW })).toBe(true);
  });

  it('بعد الخمول بنطلب، وقبلها لأ', () => {
    const idleMs = 15 * 60_000;
    expect(shouldAskForPin({ ...base, unlockedAt: NOW, now: NOW + idleMs - 1 })).toBe(false);
    expect(shouldAskForPin({ ...base, unlockedAt: NOW, now: NOW + idleMs })).toBe(true);
  });

  it('القفل اليدوي بيتطلب فورًا', () => {
    expect(shouldAskForPin({ ...base, locked: true, unlockedAt: NOW, now: NOW })).toBe(true);
  });

  it('خيارات الخمول 5 و15 و30 بس', () => {
    expect(normalizeIdle(5)).toBe(5);
    expect(normalizeIdle('30')).toBe(30);
    expect(normalizeIdle(7)).toBe(15);
    expect(normalizeIdle(null)).toBe(15);
  });
});

describe('reset_pin من المالك', () => {
  it('بيلغي الـPIN المحلي لو أحدث من وقت إنشائه', () => {
    expect(ownerResetPin('2026-12-20T10:00:00.000Z', '2026-12-21T10:00:00.000Z')).toBe(true);
  });

  it('ما بيلغيهوش لو أقدم أو مساوي', () => {
    expect(ownerResetPin('2026-12-21T10:00:00.000Z', '2026-12-20T10:00:00.000Z')).toBe(false);
    expect(ownerResetPin('2026-12-21T10:00:00.000Z', '2026-12-21T10:00:00.000Z')).toBe(false);
  });

  it('من غير تواريخ مفيش إلغاء', () => {
    expect(ownerResetPin(null, '2026-12-21T10:00:00.000Z')).toBe(false);
    expect(ownerResetPin('2026-12-21T10:00:00.000Z', null)).toBe(false);
    expect(ownerResetPin('مش تاريخ', '2026-12-21T10:00:00.000Z')).toBe(false);
  });
});
