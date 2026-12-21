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

  it('getSession رجّع error مع session فاضية = بيفشل بأمان', async () => {
    // {session:null, error} مش دليل إن الجلسة راحت — ما بنمسحش على شك.
    signOut.mockResolvedValue(OFFLINE);
    getSession.mockResolvedValue({ data: { session: null }, error: { message: 'boom' } });
    await expect(forceClearDevice()).rejects.toBeTruthy();
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });

  it('فشل مسح القاعدة ما بيدمرش الحمولات ولا قايمة «فشل رفعه»', async () => {
    signOut.mockResolvedValue({ error: null });
    disconnectAndClear.mockRejectedValueOnce(new Error('db busy'));
    localStorage.setItem('tally.failed_uploads.v1', JSON.stringify([{ key: 'k' }]));
    localStorage.setItem('tally.upload_attempts.v1', JSON.stringify({ 'poc_notes:x': 2 }));
    localStorage.setItem('tally.device_code.v1', 'POC-AAAA');
    await expect(forceClearDevice()).rejects.toBeTruthy();
    // الترتيب: القاعدة الأول. لو اتعكس، الحمولات بتضيع والمستخدم شايف «ما تمّش».
    expect(localStorage.getItem('tally.failed_uploads.v1')).not.toBeNull();
    expect(localStorage.getItem('tally.upload_attempts.v1')).not.toBeNull();
    expect(localStorage.getItem('tally.device_code.v1')).toBe('POC-AAAA');
  });

  it('الترتيب: مسح القاعدة قبل مسح بيانات المزامنة المحلية', async () => {
    signOut.mockResolvedValue({ error: null });
    localStorage.setItem('tally.failed_uploads.v1', JSON.stringify([{ key: 'k' }]));
    let during: string | null = 'not-called';
    disconnectAndClear.mockImplementationOnce(() => {
      during = localStorage.getItem('tally.failed_uploads.v1');
      return Promise.resolve();
    });
    await forceClearDevice();
    expect(during).not.toBeNull();
    expect(localStorage.getItem('tally.failed_uploads.v1')).toBeNull();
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
