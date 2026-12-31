import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AbstractPowerSyncDatabase, CrudEntry } from '@powersync/web';
import { fakeDb, type FakeStore } from './fake-queue-db';

/**
 * جهاز عليه كلاينت قديم وفيه كتابة إدارية في طابور PowerSync (`ps_crud`) وملهاش
 * عملية في `pending_ops`: لازم تتحوّل لعملية بنفس `op_id` المشتق، تترفع مرة
 * واحدة، وما تضيعش. وصدى كتابة البوابة (اللي عملته موجودة) بيتساب مش بيترفع.
 */
const sent: Record<string, unknown>[] = [];
const rpc = vi.fn(async (_name: string, args: { payload: Record<string, unknown> }) => {
  sent.push(args.payload);
  return {
    data: { status: 'applied', op_id: args.payload.op_id, rows: 1 },
    error: null,
    status: 200,
  };
});

let store: FakeStore;
let db: ReturnType<typeof fakeDb>;

vi.mock('../../src/data/supabase', () => ({
  supabase: {
    rpc: (name: string, args: { payload: Record<string, unknown> }) => rpc(name, args),
    from: () => ({ upsert: vi.fn(), update: vi.fn() }),
  },
}));

vi.mock('../../src/data/db', () => ({
  getDb: () => db,
}));

const { SupabaseConnector } = await import('../../src/data/connector');
const { opIdFor } = await import('../../src/data/repos/upload-op-id');
const { readInstallId } = await import('../../src/data/repos/device');

function powerSync(crud: CrudEntry[]) {
  const complete = vi.fn(() => Promise.resolve());
  return {
    db: {
      getNextCrudTransaction: () => Promise.resolve({ crud, complete }),
    } as unknown as AbstractPowerSyncDatabase,
    complete,
  };
}

const memberRow = {
  id: 'm1',
  user_id: 'u1',
  shop_id: 's1',
  display_name: 'كاشير',
  role: 'cashier',
  active: 1,
  pin_reset_at: null,
  removed_at: null,
  can_view_all_logs: 1,
};

describe('ترقية جهاز فيه كتابة إدارية قديمة', () => {
  beforeEach(() => {
    localStorage.clear();
    sent.length = 0;
    rpc.mockClear();
    store = { shop_members: [{ ...memberRow }] };
    db = fakeDb(store);
  });

  it('الصف القديم بيتحوّل لعملية بنفس op_id المشتق ويترفع مرة واحدة', async () => {
    const entry = {
      op: 'PATCH',
      table: 'shop_members',
      id: 'm1',
      clientId: 7,
      opData: { can_view_all_logs: 1 },
    } as unknown as CrudEntry;
    const { db: ps, complete } = powerSync([entry]);

    await new SupabaseConnector().uploadData(ps);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledTimes(1);
    const payload = sent[0] as Record<string, unknown>;
    expect(payload.kind).toBe('set_member_log_access');
    expect(payload.member_id).toBe('m1');
    expect(payload.allowed).toBe(true);
    // نفس المعرّف المشتق اللي كان الكلاينت القديم بيبعته — مفيش تنفيذ مزدوج.
    expect(payload.op_id).toBe(await opIdFor(readInstallId(), 'shop_members', 7));
    // العملية اترفعت وخلصت.
    const op = store.pending_ops?.[0] as Record<string, unknown>;
    expect(op.status).toBe('done');
  });

  it('صدى كتابة البوابة بيتساب (العملية هي اللي بترفع) — مفيش نداء زيادة', async () => {
    const entry = {
      op: 'UPDATE',
      table: 'products',
      id: 'p1',
      clientId: 9,
      opData: { price: 13000 },
    } as unknown as CrudEntry;
    // فيه عملية لمست الصف ده خلاص.
    store.pending_ops = [
      {
        id: 'op-1',
        op_id: 'op-1',
        kind: 'set_prices',
        performed_at: '2026-12-24T00:00:00.000Z',
        payload: '{}',
        before_json: '{}',
        targets: JSON.stringify([{ table: 'products', id: 'p1' }]),
        status: 'review',
        attempts: 0,
        last_error: null,
        created_at: '2026-12-24T00:00:00.000Z',
      },
    ];
    const { db: ps, complete } = powerSync([entry]);

    await new SupabaseConnector().uploadData(ps);

    expect(complete).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalled();
    expect(store.pending_ops).toHaveLength(1);
  });
});
