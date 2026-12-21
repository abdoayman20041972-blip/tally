import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearFailedUploads,
  failedUploadCount,
  listFailedUploads,
  recordFailedUpload,
  removeFailedUpload,
} from '../../src/data/failed-uploads';
import {
  bumpUploadAttempt,
  clearAllUploadAttempts,
  clearUploadAttempt,
  readAttempts,
} from '../../src/data/upload-attempts';

const entry = {
  op: 'PUT',
  table: 'poc_notes',
  rowId: 'row-1',
  data: { body: 'x' },
  message: 'boom',
  attempts: 5,
};

describe('قائمة فشل الرفع', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('بتسجل الصف وتعدّه', () => {
    recordFailedUpload(entry);
    expect(failedUploadCount()).toBe(1);
    expect(listFailedUploads()[0]?.key).toBe('poc_notes:row-1');
  });

  it('نفس الصف ما بيتكررش', () => {
    recordFailedUpload(entry);
    recordFailedUpload({ ...entry, message: 'تاني' });
    expect(failedUploadCount()).toBe(1);
    expect(listFailedUploads()[0]?.message).toBe('تاني');
  });

  it('بتشيل صف واحد وبتتمسح كلها', () => {
    recordFailedUpload(entry);
    recordFailedUpload({ ...entry, rowId: 'row-2' });
    removeFailedUpload('poc_notes:row-1');
    expect(failedUploadCount()).toBe(1);
    clearFailedUploads();
    expect(failedUploadCount()).toBe(0);
  });

  it('بتتجاهل الصفوف المش مظبوطة في التخزين', () => {
    localStorage.setItem('tally.failed_uploads.v1', JSON.stringify([{ key: 'x' }, 'nonsense']));
    expect(listFailedUploads()).toEqual([]);
  });
});

describe('عدّاد محاولات الرفع', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('بيزيد وبيتصفّر', () => {
    expect(readAttempts('poc_notes:row-1')).toBe(0);
    expect(bumpUploadAttempt('poc_notes:row-1')).toBe(1);
    expect(bumpUploadAttempt('poc_notes:row-1')).toBe(2);
    clearUploadAttempt('poc_notes:row-1');
    expect(readAttempts('poc_notes:row-1')).toBe(0);
  });

  it('بيتصفّر كله', () => {
    bumpUploadAttempt('a');
    bumpUploadAttempt('b');
    clearAllUploadAttempts();
    expect(readAttempts('a')).toBe(0);
    expect(readAttempts('b')).toBe(0);
  });
});
