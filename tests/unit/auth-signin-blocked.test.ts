import { beforeEach, describe, expect, it, vi } from 'vitest';

/** عميل وهمي: نتيجة الدخول وفحص العضوية بييجوا من الاختبار. */
const signInWithPassword = vi.fn();
const signOut = vi.fn();
const getSession = vi.fn();
const lookupMyMembership = vi.fn();
const invalidateMyMembership = vi.fn();

vi.mock('../../src/data/supabase', () => ({
  supabase: { auth: { signInWithPassword, signOut, getSession } },
}));
vi.mock('../../src/data/repos/membership', () => ({
  invalidateMyMembership,
  lookupMyMembership,
  MEMBERSHIP_WATCHDOG_MS: 15_000,
}));
vi.mock('../../src/data/repos/pin', () => ({ clearPinIfSameUser: () => false }));
vi.mock('../../src/data/sync', () => ({ prepareLocalUser: async () => false }));
vi.mock('../../src/features/pin/gate-store', () => ({ refreshPin: () => undefined }));

const { signIn } = await import('../../src/app/auth-operations');

describe('رفض الدخول: كل حالة ليها رسالتها', () => {
  beforeEach(() => {
    signInWithPassword.mockResolvedValue({ error: null });
    signOut.mockResolvedValue({ error: null });
    getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    invalidateMyMembership.mockReset();
    signOut.mockClear();
  });

  it('مفيش صف عضوية = «مشاله المالك»', async () => {
    lookupMyMembership.mockResolvedValue({ status: 'none' });

    await expect(signIn('a@b.co', 'secret')).resolves.toEqual({
      status: 'blocked',
      membership: 'removed',
    });
  });

  it('صفوف في أكتر من محل = حالة duplicate، مش «مشاله المالك»', async () => {
    lookupMyMembership.mockResolvedValue({ status: 'duplicate' });

    await expect(signIn('a@b.co', 'secret')).resolves.toEqual({
      status: 'blocked',
      membership: 'duplicate',
    });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('صف نشط = دخول عادي', async () => {
    lookupMyMembership.mockResolvedValue({
      status: 'ok',
      membership: {
        shop_id: 'shop-1',
        display_name: 'عبده أيمن',
        role: 'owner',
        active: true,
        removed_at: null,
        pin_reset_at: null,
      },
    });

    await expect(signIn('a@b.co', 'secret')).resolves.toEqual({ status: 'ok' });
    expect(signOut).not.toHaveBeenCalled();
  });

  it('فشل الفحص نفسه = خطأ، مش «مشاله المالك»', async () => {
    lookupMyMembership.mockResolvedValue({ status: 'error' });

    await expect(signIn('a@b.co', 'secret')).resolves.toEqual({
      status: 'error',
      kind: 'unknown',
    });
  });
});
