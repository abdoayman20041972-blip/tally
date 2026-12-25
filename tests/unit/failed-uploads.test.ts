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
    expect(listFailedUploads()[0]?.key).toBe('poc_notes:row-1:PUT');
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
    removeFailedUpload('poc_notes:row-1:PUT');
    expect(failedUploadCount()).toBe(1);
    clearFailedUploads();
    expect(failedUploadCount()).toBe(0);
  });

  it('PUT كامل وPATCH جزئي لنفس الصف ما بيمسحوش حمولة بعض', () => {
    recordFailedUpload({ ...entry, data: { body: 'x', shop_id: 's1' } });
    recordFailedUpload({ ...entry, op: 'PATCH', data: { body: 'y' } });
    const rows = listFailedUploads();
    expect(rows).toHaveLength(2);
    const put = rows.find((row) => row.op === 'PUT');
    expect(put?.data).toEqual({ body: 'x', shop_id: 's1' });
    const patch = rows.find((row) => row.op === 'PATCH');
    expect(patch?.data).toEqual({ body: 'y' });
  });

  it('نفس العملية بندمج الحمولة مش بتستبدلها', () => {
    recordFailedUpload({ ...entry, data: { body: 'x' } });
    recordFailedUpload({ ...entry, data: { shop_id: 's1' } });
    expect(listFailedUploads()).toHaveLength(1);
    expect(listFailedUploads()[0]?.data).toEqual({ body: 'x', shop_id: 's1' });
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
