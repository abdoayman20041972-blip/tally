import { beforeEach, describe, expect, it, vi } from 'vitest';

const disconnectAndClear = vi.fn(() => Promise.resolve());
// الطابور بيتقرا قبل المسح وبيترجع بعده: القاعدة الوهمية بتدي طابور فاضي
// (شكل الجهاز الأول)، وكتابة الرجوع بتعدّي.
const writeTransaction = vi.fn(async (run: (tx: unknown) => Promise<void>) =>
  run({ execute: () => Promise.resolve() }),
);
vi.mock('../../src/data/db', () => ({
  getDb: () => ({ disconnectAndClear, getAll: () => Promise.resolve([]), writeTransaction }),
}));
vi.mock('../../src/data/supabase', () => ({ supabase: null }));

const { prepareLocalUser, readLastUserId } = await import('../../src/data/sync');

describe('تبديل الحساب على نفس الجهاز', () => {
  beforeEach(() => {
    localStorage.clear();
    disconnectAndClear.mockClear();
  });

  it('أول تسجيل دخول: بيسجّل الحساب من غير أي مسح', async () => {
    await expect(prepareLocalUser('user-a')).resolves.toBe(false);
    expect(disconnectAndClear).not.toHaveBeenCalled();
    expect(readLastUserId()).toBe('user-a');
  });

  it('نفس الحساب تاني: مفيش مسح (عشان مايحصلش تنزيل كامل كل مرة)', async () => {
    localStorage.setItem('tally.last_user.v1', 'user-a');
    await expect(prepareLocalUser('user-a')).resolves.toBe(false);
    expect(disconnectAndClear).not.toHaveBeenCalled();
  });

  it('حساب مختلف: بيمسح بيانات الحساب القديم قبل المزامنة', async () => {
    localStorage.setItem('tally.last_user.v1', 'user-a');
    localStorage.setItem('tally.device_code.v1', 'POC-AAAA');
    localStorage.setItem('tally.upload_attempts.v1', JSON.stringify({ 'poc_notes:x': 2 }));
    localStorage.setItem('tally.failed_uploads.v1', JSON.stringify([{ key: 'k' }]));

    await expect(prepareLocalUser('user-b')).resolves.toBe(true);

    // قاعدة الجهاز (صفوف poc_notes والعداد) بتتمسح بالكامل.
    expect(disconnectAndClear).toHaveBeenCalledWith({ clearLocal: true });
    // وكود الجهاز والطابور المرتبطين بالحساب القديم.
    expect(localStorage.getItem('tally.device_code.v1')).toBeNull();
    expect(localStorage.getItem('tally.upload_attempts.v1')).toBeNull();
    expect(localStorage.getItem('tally.failed_uploads.v1')).toBeNull();
    expect(readLastUserId()).toBe('user-b');
  });
});
