import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbstractPowerSyncDatabase, CrudEntry } from '@powersync/web';

/**
 * عمود العلامة `written_while_inactive` (0026) بيكتبه السيرفر في BEFORE INSERT،
 * والكلاينت مالوش صلاحية عليه. الصف المحلي فيه العمود للعرض، فلو اترفع زي ما هو
 * الـinsert يترفض بـ42501 والكتابة تضيع — لازم يتشال قبل الرفع.
 */
const sent: Record<string, unknown>[] = [];

const upsert = vi.fn((payload: Record<string, unknown>) => {
  sent.push(payload);
  return Promise.resolve({ error: null, status: 201 });
});

const update = vi.fn((payload: Record<string, unknown>) => {
  sent.push(payload);
  return {
    eq: () => ({ select: () => Promise.resolve({ data: [{ id: 'note-1' }], error: null }) }),
  };
});

vi.mock('../../src/data/supabase', () => ({
  supabase: { from: () => ({ upsert, update }) },
}));

const { SupabaseConnector } = await import('../../src/data/connector');

function fakeDb(crud: CrudEntry[]) {
  const complete = vi.fn(() => Promise.resolve());
  const db = {
    getNextCrudTransaction: () => Promise.resolve({ crud, complete }),
  } as unknown as AbstractPowerSyncDatabase;
  return { db, complete };
}

const row = {
  id: 'note-1',
  shop_id: 'shop-1',
  body: 'نص',
  created_by: 'user-1',
  created_at: '2026-12-23T19:00:00Z',
  written_while_inactive: 0,
};

describe('رفع poc_notes من غير عمود العلامة', () => {
  beforeEach(() => {
    localStorage.clear();
    sent.length = 0;
    upsert.mockClear();
    update.mockClear();
  });

  it('PUT (upsert) ما بيبعتش written_while_inactive', async () => {
    const op = { op: 'PUT', table: 'poc_notes', id: 'note-1', opData: row } as unknown as CrudEntry;
    const { db, complete } = fakeDb([op]);

    await new SupabaseConnector().uploadData(db);

    expect(upsert).toHaveBeenCalledTimes(1);
    expect(sent[0]).not.toHaveProperty('written_while_inactive');
    expect(sent[0]).toMatchObject({ id: 'note-1', body: 'نص', shop_id: 'shop-1' });
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it('PATCH (update) ما بيبعتش العمود برضه', async () => {
    const op = {
      op: 'PATCH',
      table: 'poc_notes',
      id: 'note-1',
      opData: { body: 'نص معدّل', written_while_inactive: 1 },
    } as unknown as CrudEntry;
    const { db } = fakeDb([op]);

    await new SupabaseConnector().uploadData(db);

    expect(sent[0]).toEqual({ body: 'نص معدّل' });
  });
});
