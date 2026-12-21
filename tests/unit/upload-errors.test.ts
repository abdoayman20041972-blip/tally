import { describe, expect, it } from 'vitest';
import { isPermanentUploadError, rejectUploadOp } from '../../src/data/upload-errors';

describe('تصنيف أخطاء الرفع', () => {
  it('أخطاء بنية البيانات دائمة', () => {
    for (const code of ['23502', '23505', '23514', '22P02', '22001', '22003', 'PGRST204']) {
      expect(isPermanentUploadError({ code })).toBe(true);
    }
  });

  it('الصلاحيات والجدول المش موجود والأخطاء المؤقتة بتتعاد', () => {
    // 23503 مؤقت: ممكن الصف الأب لسه ما اترفعش.
    for (const code of ['42501', '42P01', '08006', '57014', '23503']) {
      expect(isPermanentUploadError({ code })).toBe(false);
    }
  });

  it('403 و408 و429 و401 مش دائمة حتى لو جت كـ status بس', () => {
    for (const status of [401, 403, 408, 425, 429]) {
      expect(isPermanentUploadError({ status })).toBe(false);
    }
  });

  it('500 وأخطاء الشبكة من غير status بتتعاد، و400 الدائمة بتفضل دائمة', () => {
    expect(isPermanentUploadError({ status: 500 })).toBe(false);
    expect(isPermanentUploadError({ status: 503, code: '42501' })).toBe(false);
    expect(isPermanentUploadError({ status: 400 })).toBe(true);
    expect(isPermanentUploadError({ status: 422 })).toBe(true);
  });

  it('أي حاجة مش كائن مش خطأ دائم', () => {
    expect(isPermanentUploadError(null)).toBe(false);
    expect(isPermanentUploadError('boom')).toBe(false);
    expect(isPermanentUploadError(undefined)).toBe(false);
  });
});

describe('عمليات الرفع المسموحة', () => {
  it('upsert وupdate على poc_notes مسموحين', () => {
    expect(rejectUploadOp({ op: 'PUT', table: 'poc_notes', id: 'a' })).toBeNull();
    expect(rejectUploadOp({ op: 'PATCH', table: 'poc_notes', id: 'a' })).toBeNull();
  });

  it('الحذف مرفوض على أي جدول', () => {
    expect(rejectUploadOp({ op: 'DELETE', table: 'poc_notes', id: 'a' })).toContain(
      'unexpected-delete',
    );
  });

  it('أي جدول غير poc_notes مرفوض', () => {
    expect(rejectUploadOp({ op: 'PUT', table: 'sales', id: 'a' })).toContain('unexpected-table');
  });
});
