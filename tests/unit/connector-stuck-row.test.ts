import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbstractPowerSyncDatabase, CrudEntry } from '@powersync/web';

/** السيرفر بيرفض بـ42501 (صلاحيات) في كل مرة — نفس حالة الصف العالق. */
const DENIED = { error: { code: '42501', message: 'permission denied' }, status: 401 };
const upsert = vi.fn(() => Promise.resolve(DENIED));
const update = vi.fn(() => ({
  eq: () => ({ select: () => Promise.resolve({ data: null, ...DENIED }) }),
}));

vi.mock('../../src/data/supabase', () => ({
  supabase: { from: () => ({ upsert, update }) },
}));

const { SupabaseConnector } = await import('../../src/data/connector');
const { listFailed } = await import('../../src/data/repos/failed-uploads');

const op = {
  op: 'PUT',
  table: 'poc_notes',
  id: 'note-stuck',
  opData: { title: 'صف بيترفض دايماً' },
} as unknown as CrudEntry;

/** قاعدة وهمية بترجّع نفس الصف لحد ما نكمّل، وبعدها الطابور فاضي. */
function fakeDb(crudFor: () => CrudEntry[] | null) {
  const complete = vi.fn(() => Promise.resolve());
  const db = {
    getNextCrudTransaction: () => {
      const crud = crudFor();
      return Promise.resolve(crud ? { crud, complete } : null);
    },
  } as unknown as AbstractPowerSyncDatabase;
  return { db, complete };
}

describe('الصف اللي بيترفض دايماً (42501)', () => {
  beforeEach(() => {
    localStorage.clear();
    upsert.mockClear();
  });

  it('ما بيعلّقش الطابور: 4 محاولات إعادة، والخامسة dead-letter والطابور بيكمّل', async () => {
    const connector = new SupabaseConnector();
    let round = 0;
    const { db, complete } = fakeDb(() => {
      round += 1;
      return round <= 5 ? [op] : null;
    });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await expect(connector.uploadData(db)).rejects.toBeTruthy();
      expect(listFailed()).toHaveLength(0);
    }
    // المحاولة الخامسة: مفيش throw، الصف اتحول لقائمة «فشل رفعه»، والمعاملة اتقفلت.
    await expect(connector.uploadData(db)).resolves.toBeUndefined();
    expect(complete).toHaveBeenCalledTimes(1);
    const failed = listFailed();
    expect(failed).toHaveLength(1);
    expect(failed[0]?.rowId).toBe('note-stuck');
    expect(failed[0]?.attempts).toBe(5);

    // الطابور مش واقف: النداء اللي بعده بيرجع عادي (مفيش صف عالق).
    await expect(connector.uploadData(db)).resolves.toBeUndefined();
    expect(listFailed()).toHaveLength(1);
  });
});
