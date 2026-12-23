import { beforeEach, describe, expect, it } from 'vitest';
import { readPin } from '../../src/data/repos/pin';

const KEY = 'tally.pin.v1';

function seed(extra: Record<string, unknown>): void {
  localStorage.setItem(
    KEY,
    JSON.stringify({
      salt: 'c2FsdA==',
      hash: 'aGFzaA==',
      iterations: 120_000,
      createdAt: '2026-12-22T10:00:00.000Z',
      idleMinutes: 5,
      userId: 'user-1',
      ...extra,
    }),
  );
}

describe('سجل الـPIN المحفوظ (مراجعة 12)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('resetAt بيتقرا راجع زي ما اتكتب', () => {
    seed({ resetAt: '2026-12-22T11:00:00.000Z' });
    expect(readPin()?.resetAt).toBe('2026-12-22T11:00:00.000Z');
  });

  it('سجل قديم بلا resetAt بيرجع null مش undefined', () => {
    seed({});
    expect(readPin()?.resetAt).toBeNull();
  });
});
