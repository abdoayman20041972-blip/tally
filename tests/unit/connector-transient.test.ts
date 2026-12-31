import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbstractPowerSyncDatabase, CrudEntry } from '@powersync/web';

/** ردّ السيرفر: فشل شبكة، أو فشل دائم، أو نجاح. */
let reply: () => Promise<unknown> = () => Promise.resolve({ error: null, status: 201 });
const upsert = vi.fn(() => reply());
const update = vi.fn(() => ({ eq: () => ({ select: () => reply() }) }));

vi.mock('../../src/data/supabase', () => ({
  supabase: { from: () => ({ upsert, update }) },
}));

const { SupabaseConnector } = await import('../../src/data/connector');
const { listFailed } = await import('../../src/data/repos/failed-uploads');
const { readLog } = await import('../../src/infra/logger');
const { readUploadLevel, resetUploadLevel } = await import('../../src/data/sync-signal');

const op = {
  op: 'PUT',
  table: 'poc_notes',
  id: 'note-1',
  opData: { title: 'x' },
} as unknown as CrudEntry;

function fakeDb(crud: CrudEntry[]) {
  return {
    getNextCrudTransaction: () => Promise.resolve({ crud, complete: () => Promise.resolve() }),
  } as unknown as AbstractPowerSyncDatabase;
}

describe('فشل الشبكة المؤقت في الـconnector', () => {
  beforeEach(() => {
    localStorage.clear();
    resetUploadLevel();
    upsert.mockClear();
  });

  it('ما بيتسجلش في سجل الأخطاء، والشارة تفضل «بتزامن» وترجع طبيعية بعد النجاح', async () => {
    const connector = new SupabaseConnector();
    const db = fakeDb([op]);

    // النت لسه ما استقرش بعد رجوعه: أول محاولة رفع ترمي Failed to fetch.
    reply = () => Promise.reject(new TypeError('Failed to fetch'));
    await expect(connector.uploadData(db)).rejects.toBeTruthy();
    expect(readLog()).toHaveLength(0);
    expect(readUploadLevel()).toBe('transient');
    expect(listFailed()).toHaveLength(0);

    // المحاولة اللي بعدها نجحت لوحدها.
    reply = () => Promise.resolve({ error: null, status: 201 });
    await expect(connector.uploadData(db)).resolves.toBeUndefined();
    expect(readLog()).toHaveLength(0);
    expect(readUploadLevel()).toBe('clear');
  });

  it('الفشل الدائم بيتسجل كخطأ وبيتحول «فشل رفعه» والشارة «مشكلة»', async () => {
    const connector = new SupabaseConnector();
    const db = fakeDb([op]);
    reply = () => Promise.resolve({ error: { code: '23502', message: 'null value' }, status: 400 });

    await expect(connector.uploadData(db)).resolves.toBeUndefined();
    expect(readLog()).toHaveLength(1);
    expect(readUploadLevel()).toBe('problem');
    expect(listFailed()).toHaveLength(1);
  });
});
