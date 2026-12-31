import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  record: null as null | {
    salt: string;
    hash: string;
    createdAt: string;
    idleMinutes: number;
    userId: string;
  },
  attempts: { wrong: 0, lockedUntil: 0 },
}));

vi.mock('../../src/data/repos/pin', () => ({
  readPin: () => state.record,
  readAttempts: () => state.attempts,
  writeAttempts: (next: { wrong: number; lockedUntil: number }) => {
    state.attempts = next;
  },
  clearPin: () => {
    state.record = null;
  },
  // المدة من الإعدادات: مفيش تخصيص في الاختبار، فبترجع null.
  readIdleOverride: () => null,
  verifyPin: () => Promise.resolve(true),
}));

import {
  getSnapshot,
  lockNow,
  markUnlocked,
  refreshPin,
  resetGateForTests,
  subscribe,
} from '../../src/features/pin/gate-store';

/** PIN محفوظ بخمول 5 دقايق. */
function seedPin(): void {
  state.record = {
    salt: 'salt',
    hash: 'hash',
    createdAt: '2026-12-22T10:00:00.000Z',
    idleMinutes: 5,
    userId: 'user-1',
  };
  state.attempts = { wrong: 0, lockedUntil: 0 };
  resetGateForTests();
  refreshPin();
}

describe('حالة قفل الجهاز المشتركة (مراجعة 8، 2.1 و2.2)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('القفل ما بيفتحش لوحده مع مرور الوقت', () => {
    seedPin();
    const stop = subscribe(() => {});
    expect(getSnapshot().state).toBe('locked');
    vi.advanceTimersByTime(30 * 60 * 1000);
    expect(getSnapshot().state).toBe('locked');
    stop();
  });

  it('النشاط على شاشة القفل ما بيتحسبش نشاط', () => {
    seedPin();
    const stop = subscribe(() => {});
    for (let i = 0; i < 5; i += 1) {
      window.dispatchEvent(new Event('pointerdown'));
      vi.advanceTimersByTime(60 * 1000);
    }
    expect(getSnapshot().state).toBe('locked');
    stop();
  });

  it('lock() بيقفل فورًا عند كل المشتركين', () => {
    seedPin();
    markUnlocked();
    expect(getSnapshot().state).toBe('open');
    let calls = 0;
    const stopA = subscribe(() => {
      calls += 1;
    });
    const stopB = subscribe(() => {
      calls += 1;
    });
    lockNow();
    expect(getSnapshot().state).toBe('locked');
    expect(calls).toBe(2);
    stopA();
    stopB();
  });
});
