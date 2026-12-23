import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * قرار عبده (بند 20): الخروج من حساب موقوف بيمسح بيانات الجهاز، و«فشل رفعه»
 * هو السجل الوحيد للشغل اللي اترفض — لازم يفضل بعد المسح.
 *
 * المسح هنا بيوّضح الحالة الصعبة: الفصل والمسح بيمسحوا الـlocalStorage كله
 * (زي ما أي مسح محلي ممكن يعمل)، والقايمة لازم ترجع بعدهم.
 */
const signOut = vi.fn(() => Promise.resolve({ error: null }));
const disconnectAndClearSync = vi.fn(() => {
  localStorage.clear();
  return Promise.resolve();
});

vi.mock('../../src/data/supabase', () => ({ supabase: { auth: { signOut } } }));
vi.mock('../../src/data/sync', () => ({
  connectSync: () => Promise.resolve(),
  disconnectAndClearSync,
}));
vi.mock('../../src/data/repos/sync-status', () => ({
  readPendingUploadCount: () => Promise.resolve(0),
}));
vi.mock('../../src/features/pin/gate-store', () => ({ refreshPin: () => undefined }));
vi.mock('../../src/infra/logger', () => ({ logError: () => undefined }));
vi.mock('../../src/data/repos/membership', () => ({ invalidateMyMembership: () => undefined }));

const { leaveBlockedAccount } = await import('../../src/app/sign-out');
const { recordFailedUpload, listFailedUploads } = await import('../../src/data/failed-uploads');

describe('الخروج من حساب موقوف', () => {
  beforeEach(() => {
    localStorage.clear();
    disconnectAndClearSync.mockClear();
    signOut.mockClear();
  });

  it('صفوف «فشل رفعه» بتفضل بعد المسح المحلي', async () => {
    recordFailedUpload({
      op: 'PUT',
      table: 'poc_notes',
      rowId: 'note-refused',
      data: { id: 'note-refused', body: 'نص مرفوض' },
      message: 'permission denied',
      attempts: 5,
    });
    expect(listFailedUploads()).toHaveLength(1);

    await leaveBlockedAccount();

    const left = listFailedUploads();
    expect(left).toHaveLength(1);
    expect(left[0]?.rowId).toBe('note-refused');
    expect(left[0]?.message).toBe('permission denied');
  });

  it('المسح نفسه بيحصل، والخروج بيتم', async () => {
    await leaveBlockedAccount();
    expect(disconnectAndClearSync).toHaveBeenCalledWith({ clearLocal: true });
    expect(signOut).toHaveBeenCalled();
  });

  it('قايمة فاضية ما بتضيفش صفوف', async () => {
    await leaveBlockedAccount();
    expect(listFailedUploads()).toEqual([]);
  });
});
