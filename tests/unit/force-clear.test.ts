import { beforeEach, describe, expect, it, vi } from 'vitest';

/** عميل وهمي: signOut/getSession بيردوا باللي الحالة عايزاه. */
const signOut = vi.fn();
const getSession = vi.fn();
const disconnectAndClear = vi.fn(() => Promise.resolve());

vi.mock('../../src/data/supabase', () => ({
  supabase: { auth: { signOut, getSession } },
}));
vi.mock('../../src/data/db', () => ({
  getDb: () => ({ disconnectAndClear }),
}));

const { forceClearDevice, clearSyncLocalState } = await import('../../src/data/sync');

const OFFLINE = { error: { message: 'Failed to fetch', status: 0 } };

describe('المسح القسري', () => {
  beforeEach(() => {
    localStorage.clear();
    signOut.mockReset();
    getSession.mockReset();
    disconnectAndClear.mockClear();
  });

  it('signOut نجح = بيمسح الجهاز ويكمّل', async () => {
    signOut.mockResolvedValue({ error: null });
    await expect(forceClearDevice()).resolves.toBeUndefined();
    expect(disconnectAndClear).toHaveBeenCalledWith({ clearLocal: true });
  });

  it('أوفلاين: signOut رجّع error والجلسة اتشالت محليًا = المسح بيكمّل', async () => {
    // دي الحالة اللي كانت بتفشل من أول تأكيد: المخرج المخصص للأوفلاين ما كانش شغال.
    signOut.mockResolvedValue(OFFLINE);
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(forceClearDevice()).resolves.toBeUndefined();
    expect(disconnectAndClear).toHaveBeenCalledWith({ clearLocal: true });
  });

  it('signOut رجّع error والجلسة لسه موجودة = بيفشل وما بيمسحش', async () => {
    signOut.mockResolvedValue(OFFLINE);
    getSession.mockResolvedValue({ data: { session: { access_token: 'x' } } });
    await expect(forceClearDevice()).rejects.toBeTruthy();
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });

  it('مش قادرين نتأكد من الجلسة = بيفشل بأمان (مفيش مسح)', async () => {
    signOut.mockResolvedValue(OFFLINE);
    getSession.mockRejectedValue(new Error('storage blocked'));
    await expect(forceClearDevice()).rejects.toBeTruthy();
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });

  it('المسح القسري بيمسح بيانات المزامنة المحلية كمان مش بس قاعدة الجهاز', () => {
    localStorage.setItem('tally.upload_attempts.v1', JSON.stringify({ 'poc_notes:x': 3 }));
    localStorage.setItem('tally.failed_uploads.v1', JSON.stringify([{ key: 'k' }]));
    localStorage.setItem('tally.sync_issue.v1', JSON.stringify({ at: 't', message: 'm' }));
    localStorage.setItem('tally.device_code.v1', 'POC-AAAA');
    localStorage.setItem('tally.error_log.v1', '[]');
    clearSyncLocalState();
    for (const key of [
      'tally.upload_attempts.v1',
      'tally.failed_uploads.v1',
      'tally.sync_issue.v1',
      'tally.device_code.v1',
    ]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
    // سجل الأخطاء بيفضل: التحذير بيقول كده، والسلوك لازم يطابقه.
    expect(localStorage.getItem('tally.error_log.v1')).toBe('[]');
  });
});
