import { beforeEach, describe, expect, it, vi } from 'vitest';

// المجلة بتشتغل على `localStorage` بس، والقاعدة مش محتاجة تتفتح في الاختبار.
vi.mock('../../src/data/db', () => ({ getDb: () => ({ getAll: () => Promise.resolve([]) }) }));
import { submitOp } from '../../src/data/write-gate';
import { drainPendingOps } from '../../src/data/ops-upload';
import {
  journalQueue,
  readQueueJournal,
  type QueueCarryRow,
} from '../../src/data/repos/queue-carry';
import { fakeDb, type FakeStore } from './fake-queue-db';

/**
 * جولة Muse 13: تابعات العميل في كل مخارج التفريغ، ومجلة حمل الطابور.
 */

function store(): FakeStore {
  return { sales: [], customers: [] };
}

const CUSTOMER_OP = { name: 'حسن', phone: '01001234567' };

async function queuedCustomer(db: ReturnType<typeof fakeDb>) {
  const { opId } = await submitOp('create_customer', CUSTOMER_OP, { db });
  return opId;
}

async function queuedSaleCustomer(db: ReturnType<typeof fakeDb>, customerId: string) {
  const { opId } = await submitOp(
    'set_sale_customer',
    { sale_id: 'sale-1', base_rev: 1, device_code: 'A1', customer_id: customerId },
    { db },
  );
  return opId;
}

function statusOf(db: ReturnType<typeof fakeDb>, opId: string): string {
  const row = (db.store.pending_ops ?? []).find((item) => item.op_id === opId);
  return String(row?.status);
}

describe('تابعات العميل في التفريغ', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('عميل دخل المراجعة: التابع اللي في نفس الدورة ما بيترفعش', async () => {
    const db = fakeDb(store());
    const customerId = await queuedCustomer(db);
    const dependentId = await queuedSaleCustomer(db, customerId);
    const call = vi.fn(async (payload: Record<string, unknown>) => ({
      data: {
        status: 'review',
        reason: 'permission_pending',
        op_id: payload.op_id,
        current: null,
      },
      status: 200,
    }));

    await drainPendingOps({ db, call });

    // التابع اتحجز ومترفعش خالص.
    expect(call).toHaveBeenCalledTimes(1);
    expect(statusOf(db, customerId)).toBe('review');
    expect(statusOf(db, dependentId)).toBe('blocked');
  });

  it('عميل اترفض: تابعه بيترفض معاه بدل ما يترفع ويترفض نهائيًا', async () => {
    const db = fakeDb(store());
    const customerId = await queuedCustomer(db);
    const dependentId = await queuedSaleCustomer(db, customerId);
    const call = vi.fn(async (payload: Record<string, unknown>) => {
      if (payload.kind === 'create_customer') {
        return {
          data: { status: 'rejected', reason: 'bad_payload', op_id: payload.op_id },
          status: 200,
        };
      }
      throw new Error('التابع ما كانش المفروض يترفع');
    });

    await drainPendingOps({ db, call });

    expect(call).toHaveBeenCalledTimes(1);
    expect(statusOf(db, customerId)).toBe('rejected');
    const row = (db.store.pending_ops ?? []).find((item) => item.op_id === dependentId);
    expect(row?.status).toBe('rejected');
    expect(String(row?.last_error)).toContain('cascade_of');
  });
});

function carryRow(opId: string, payload = '{}'): QueueCarryRow {
  return {
    id: opId,
    op_id: opId,
    kind: 'set_prices',
    performed_at: '2026-12-27T00:00:00.000Z',
    payload,
    before_json: '{}',
    targets: '[]',
    status: 'queued',
    attempts: 0,
    last_error: null,
    blocked_by: null,
    blocked_at: null,
    user_id: 'user-a',
    created_at: '2026-12-27T00:00:00.000Z',
  };
}

describe('مجلة حمل الطابور', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('بترجّع الطابور زي ما هو', () => {
    expect(journalQueue([carryRow('op-1')])).toBe(true);
    const rows = readQueueJournal();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.op_id).toBe('op-1');
  });

  it('السقف بالبايت: نص عربي كبير بيترفض بدل ما يترمي بصمت', () => {
    // العربي حرفين UTF-8 للحرف، فـ1.1 مليون حرف = 2.2 ميجا بايت: فوق السقف.
    const heavy = carryRow('op-2', JSON.stringify({ note: 'ط'.repeat(1_100_000) }));
    expect(journalQueue([heavy])).toBe(false);
    expect(readQueueJournal()).toHaveLength(0);
  });

  it('صفوف مش بشكل طابور بتتجاهل عند الرجوع', () => {
    localStorage.setItem(
      'tally.queue_carry.v1',
      JSON.stringify([{ op_id: 'x' }, carryRow('op-3')]),
    );
    const rows = readQueueJournal();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.op_id).toBe('op-3');
  });
});
