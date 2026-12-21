import { describe, expect, it } from 'vitest';
import {
  classifyUploadError,
  decideUploadFailure,
  isPermanentUploadError,
  rejectUploadOp,
} from '../../src/data/upload-errors';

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

describe('تصنيف المحاولات (ميوز جولة 2)', () => {
  it('الأخطاء المؤقتة ما بتحرقش العدّاد', () => {
    for (const error of [
      new Error('fetch failed'),
      { status: 500 },
      { status: 503 },
      { status: 429 },
      { status: 401 },
      { status: 403 },
      { code: '08006' },
      { code: 'PGRST301' },
    ]) {
      expect(classifyUploadError(error), JSON.stringify(error)).toBe('transient');
    }
  });

  it('أخطاء بيانات معروفة دائمة', () => {
    for (const code of ['23502', '23505', '23514', '22P02', '22001', '22003', 'PGRST204']) {
      expect(classifyUploadError({ code })).toBe('permanent');
    }
  });

  it('4xx من غير code رفض نهائي (413/بوابة/WAF) مش مؤقت للأبد', () => {
    expect(classifyUploadError({ status: 413 })).toBe('permanent');
    expect(classifyUploadError({ status: 400 })).toBe('permanent');
    // اللي هو retryable صريح بيفضل مؤقت.
    expect(classifyUploadError({ status: 408 })).toBe('transient');
    expect(classifyUploadError({ status: 429 })).toBe('transient');
  });

  it('42501 و42P01 و23503 بتتحسب وبتتحول بعد 5 محاولات (مش إعادة أبدية)', () => {
    for (const code of ['42501', '42P01', '23503']) {
      expect(classifyUploadError({ code })).toBe('unknown');
      expect(decideUploadFailure('unknown', 4)).toBe('retry');
      expect(decideUploadFailure('unknown', 5)).toBe('dead-letter');
    }
  });

  it('42501 مع 401/403 بيفضل «مش معروف» — فحص الحالة ما بيبلعش كود الصلاحيات', () => {
    // الحالة الحقيقية من PostgREST: الرفض بييجي 401 ومعه 42501. لو فحص الحالة سبق
    // الكود، الصف بيتعاد للأبد وبيعلّق الطابور — وده اللي كان بيحصل.
    expect(classifyUploadError({ code: '42501', status: 401 })).toBe('unknown');
    expect(classifyUploadError({ code: '42501', status: 403 })).toBe('unknown');
    expect(classifyUploadError({ code: '42P01', status: 404 })).toBe('unknown');
    expect(classifyUploadError({ code: '23503', status: 409 })).toBe('unknown');
    // توكن منتهي (PGRST301) لسه مؤقت: التجديد بيحلها.
    expect(classifyUploadError({ code: 'PGRST301', status: 401 })).toBe('transient');
  });

  it('المؤقت بيتعاد مهما كان عدد المحاولات، والدائم فورًا dead-letter', () => {
    expect(decideUploadFailure('transient', 999)).toBe('retry');
    expect(decideUploadFailure('permanent', 1)).toBe('dead-letter');
  });

  it('أي كود مش معروف بيتحسب لحد 5 محاولات', () => {
    expect(classifyUploadError({ code: '99999', status: 400 })).toBe('unknown');
    expect(classifyUploadError({ code: 'PGRST999' })).toBe('unknown');
  });
});
