import { describe, expect, it } from 'vitest';
import { ownerGate } from '../../src/features/auth/owner-gate';
import type { MembershipLookup } from '../../src/data/repos/membership';

function lookup(
  role: 'owner' | 'cashier',
  overrides: Partial<{ active: boolean; removed_at: string | null }> = {},
): MembershipLookup {
  return {
    status: 'ok',
    membership: {
      shop_id: 'shop-1',
      display_name: 'أحمد',
      role,
      active: true,
      removed_at: null,
      pin_reset_at: null,
      ...overrides,
    },
  };
}

describe('بوابة المالك: أدوات المالك ما تفتحش للكاشير', () => {
  it('مالك نشط = مسموح', () => {
    expect(ownerGate(lookup('owner'))).toBe('owner');
  });

  it('كاشير = مرفوض، والمسار بيترجع للرئيسية', () => {
    expect(ownerGate(lookup('cashier'))).toBe('denied');
  });

  it('مالك موقوف أو مشال = مرفوض', () => {
    expect(ownerGate(lookup('owner', { active: false }))).toBe('denied');
    expect(ownerGate(lookup('owner', { removed_at: '2026-12-23T00:00:00Z' }))).toBe('denied');
  });

  it('مفيش عضوية أو عضوية مكررة = مرفوض', () => {
    expect(ownerGate({ status: 'none' })).toBe('denied');
    expect(ownerGate({ status: 'duplicate' })).toBe('denied');
  });

  it('فشل الفحص مش رفض: المالك ما يتطردش من شاشته لما النت يقطع', () => {
    expect(ownerGate({ status: 'error' })).toBe('error');
  });

  it('لسه ما اتحققناش = انتظار، مش رفض', () => {
    expect(ownerGate(null)).toBe('checking');
  });
});
