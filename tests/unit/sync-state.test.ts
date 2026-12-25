import { describe, expect, it } from 'vitest';
import { resolveSyncState, type SyncStateInput } from '../../src/ui/sync-state';

const base: SyncStateInput = {
  configured: true,
  signedIn: true,
  online: true,
  connected: true,
  pendingCount: 0,
  error: null,
  transient: false,
};

describe('حالة شارة المزامنة', () => {
  it('كل حاجة تمام = متزامنة', () => {
    expect(resolveSyncState(base)).toBe('online');
  });

  it('فشل شبكة مؤقت ما بيقلبهاش «مشكلة» — تفضل بتزامن وترجع لوحدها', () => {
    // ده بالظبط اللي حصل على تليفون عبده: Failed to fetch بعد رجوع النت.
    // العملية لسه في الطابور (pendingCount > 0) → «بتزامن»، مش «مشكلة».
    expect(
      resolveSyncState({
        ...base,
        error: 'TypeError: Failed to fetch',
        transient: true,
        pendingCount: 1,
      }),
    ).toBe('syncing');
    // ولو الطابور فضي بعد كده، ترجع «متزامنة» من غير ما تحتاج تدخّل.
    expect(resolveSyncState({ ...base, error: null, transient: true })).toBe('online');
  });

  it('الفشل الحقيقي = مشكلة', () => {
    expect(resolveSyncState({ ...base, error: 'permission denied', transient: false })).toBe(
      'problem',
    );
  });

  it('فيه عمليات مستنية الرفع = بتزامن مش متزامنة', () => {
    expect(resolveSyncState({ ...base, pendingCount: 2 })).toBe('syncing');
  });

  it('الترتيب: مش متظبطة ← مش داخلة ← أوفلاين ← مشكلة', () => {
    expect(resolveSyncState({ ...base, configured: false })).toBe('unconfigured');
    expect(resolveSyncState({ ...base, signedIn: false })).toBe('signedOut');
    expect(resolveSyncState({ ...base, online: false, error: 'x' })).toBe('offline');
    expect(resolveSyncState({ ...base, connected: false, error: 'x' })).toBe('problem');
    expect(resolveSyncState({ ...base, connected: false })).toBe('syncing');
  });
});
