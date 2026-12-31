import { describe, expect, it } from 'vitest';
import {
  normalSignOutDecision,
  signOutBlockedMessage,
} from '../../src/features/poc/sign-out-policy';
import { t } from '../../src/i18n/ar';

describe('سياسة الخروج العادي', () => {
  it('عدّاد مش معروف (null) = الخروج متوقف: ممكن يكون فيه عمليات هتضيع', () => {
    expect(normalSignOutDecision(null)).toBe('blocked-unknown');
  });

  it('صفر عمليات معلقة = الخروج يمشي', () => {
    expect(normalSignOutDecision(0)).toBe('proceed');
  });

  it('عمليات معلقة معروفة > 0 = الخروج متوقف لحد الرفع', () => {
    expect(normalSignOutDecision(1)).toBe('blocked');
    expect(normalSignOutDecision(7)).toBe('blocked');
  });

  it('رسالة المنع بتفرق بين «فيه عمليات» و«مش عارف»، والمخرج مذكور في التانية', () => {
    expect(signOutBlockedMessage('proceed', 0)).toBeNull();
    expect(signOutBlockedMessage('blocked', 3)).toBe(t('pocSignOutBlocked', { count: 3 }));
    const unknown = signOutBlockedMessage('blocked-unknown', null);
    expect(unknown).toBe(t('pocSignOutUnknown'));
    // الرسالة لازم تدل على المخرج، وإلا المستخدم محبوس من غير ما يعرف.
    expect(unknown).toContain(t('forceClear'));
  });
});
