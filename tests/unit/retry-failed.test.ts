import { beforeEach, describe, expect, it } from 'vitest';
import { recordFailedUpload, listFailedUploads } from '../../src/data/failed-uploads';
import { retryFailed, type RetryDb } from '../../src/data/repos/failed-uploads';

function fakeDb(options: { exists: boolean; rowsAffected?: number }) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const db: RetryDb = {
    async writeTransaction<T>(work: Parameters<RetryDb['writeTransaction']>[0] & object) {
      return (work as unknown as (tx: unknown) => Promise<T>)({
        async getOptional() {
          return options.exists ? { id: 'row-1' } : null;
        },
        async execute(sql: string, params: unknown[]) {
          calls.push({ sql, params });
          return { rowsAffected: options.rowsAffected ?? 1 };
        },
      });
    },
  };
  return { db, calls };
}

const entry = {
  op: 'PATCH',
  table: 'poc_notes',
  rowId: 'row-1',
  data: { body: 'x' },
  message: 'boom',
  attempts: 5,
};

describe('إعادة محاولة صف فاشل', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('الصف موجود وrowsAffected صفر: بنعتبرها نجحت ونمسح الإدخال', async () => {
    recordFailedUpload(entry);
    const { db, calls } = fakeDb({ exists: true, rowsAffected: 0 });
    await retryFailed({ ...entry, key: 'poc_notes:row-1:PATCH', at: '' }, { db });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql.startsWith('UPDATE')).toBe(true);
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('الصف مش موجود مع PATCH: بترمي والإدخال بيفضل', async () => {
    recordFailedUpload(entry);
    const { db, calls } = fakeDb({ exists: false });
    await expect(
      retryFailed({ ...entry, key: 'poc_notes:row-1:PATCH', at: '' }, { db }),
    ).rejects.toThrow('retry-row-missing');
    expect(calls).toHaveLength(0);
    expect(listFailedUploads()).toHaveLength(1);
  });

  it('PUT بيبني INSERT OR REPLACE وبيتأكد إن الصف اتكتب', async () => {
    recordFailedUpload({ ...entry, op: 'PUT' });
    const { db, calls } = fakeDb({ exists: true, rowsAffected: 0 });
    await retryFailed({ ...entry, op: 'PUT', key: 'poc_notes:row-1:PUT', at: '' }, { db });
    expect(calls[0]?.sql.startsWith('INSERT OR REPLACE')).toBe(true);
    expect(listFailedUploads()).toHaveLength(0);
  });

  it('حمولة فاضية: بترمي ومفيش حذف صامت', async () => {
    recordFailedUpload({ ...entry, data: {} });
    const { db, calls } = fakeDb({ exists: true });
    await expect(
      retryFailed({ ...entry, data: {}, key: 'poc_notes:row-1:PATCH', at: '' }, { db }),
    ).rejects.toThrow('retry-empty-payload');
    expect(calls).toHaveLength(0);
    expect(listFailedUploads()).toHaveLength(1);
  });
});
