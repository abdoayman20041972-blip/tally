import { describe, expect, it } from 'vitest';
import { signOutDecision } from '../../src/features/poc/sign-out-policy';

describe('سياسة الخروج', () => {
  it('عدّاد مش معروف (null) ما بيقفلش الخروج ولا المسح', () => {
    // قراءة الطابور فشلت: مفيش دليل على عمليات ضايعة، والمستخدم مش هيتحبس.
    expect(signOutDecision(null)).toBe('proceed');
  });

  it('صفر عمليات معلقة = الخروج يمشي', () => {
    expect(signOutDecision(0)).toBe('proceed');
  });

  it('عمليات معلقة معروفة > 0 = الخروج متوقف لحد الرفع', () => {
    expect(signOutDecision(1)).toBe('blocked');
    expect(signOutDecision(7)).toBe('blocked');
  });
});
