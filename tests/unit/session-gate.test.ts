import { describe, expect, it } from 'vitest';
import { decideSessionGate } from '../../src/features/auth/session-gate';
import type { MembershipLookup } from '../../src/data/repos/membership';

function member(overrides: Partial<{ active: boolean; removed_at: string | null }>) {
  return {
    status: 'ok' as const,
    membership: {
      shop_id: 'shop-1',
      display_name: 'أحمد',
      role: 'cashier' as const,
      active: true,
      removed_at: null,
      pin_reset_at: null,
      ...overrides,
    },
  } satisfies MembershipLookup;
}

describe('بوابة الجلسة المحفوظة (مراجعة 9، بند 2.3)', () => {
  it('عضوية نشطة غير مشالة بتفتح', () => {
    expect(decideSessionGate(member({}))).toBe('ok');
  });

  it('عضو موقوف بيتقفل قبل أي محتوى', () => {
    expect(decideSessionGate(member({ active: false }))).toBe('blocked');
  });

  it('عضو مشال بيتقفل حتى لو active', () => {
    expect(decideSessionGate(member({ removed_at: '2026-12-20T10:00:00.000Z' }))).toBe('blocked');
  });

  it('مفيش صف عضوية = خروج', () => {
    expect(decideSessionGate({ status: 'none' })).toBe('blocked');
  });

  it('فشل الفحص حالة لوحدها، مش نفس «مفيش عضوية»', () => {
    expect(decideSessionGate({ status: 'error' })).toBe('offline');
  });
});
