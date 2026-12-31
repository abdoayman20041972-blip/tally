import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, products, type FakeStore } from './fake-queue-db';

/**
 * طابور كله محجوز (`blocked`) — مراجعة جيمناي هليوم، عالي-1.
 *
 * العملية المحجوزة مستنية قرار مالك، والقرار بيتحسم جوه التفريغ. عدّاد الاستئناف
 * كان بيعدّ `queued` بس، فطابور كله محجوز كان بيتقرأ «فاضي»: العلامة تتشال،
 * التفريغ ما يتناداش، وتسوية القرارات ما تحصلش — العملية تفضل محجوزة للأبد.
 *
 * الاختبار هنا بيمسك النداء الافتراضي نفسه (مش عدّاد محقون) عشان يرجع أحمر لو
 * رجع حد يعدّ `queued` لوحده تاني.
 */

const holder = vi.hoisted(() => ({ db: null as unknown }));

vi.mock('../../src/data/db', () => ({ getDb: () => holder.db }));

function store(): FakeStore {
  return { products: products.map((row) => ({ ...row })) };
}

function blockedRow(opId: string): Record<string, unknown> {
  return {
    id: `row-${opId}`,
    op_id: opId,
    kind: 'finalize_sale',
    status: 'blocked',
    attempts: 0,
    last_error: null,
    payload: '{}',
    targets: '[]',
    created_at: '2026-12-25T00:00:00.000Z',
  };
}

describe('استئناف الطابور المحجوز', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('طابور كله blocked بيتقرأ شغل مستني، والتفريغ بيتنادى', async () => {
    const data = store();
    data.pending_ops = [blockedRow('op-1'), blockedRow('op-2')];
    holder.db = fakeDb(data);

    let nudges = 0;
    const { resumePendingOps } = await import('../../src/data/ops-nudge');
    await resumePendingOps({
      nudge: () => {
        nudges += 1;
      },
    });

    expect(nudges).toBe(1);
  });

  it('طابور فاضي بيسيب التفريغ في حاله', async () => {
    const data = store();
    data.pending_ops = [];
    holder.db = fakeDb(data);

    let nudges = 0;
    const { resumePendingOps } = await import('../../src/data/ops-nudge');
    await resumePendingOps({
      nudge: () => {
        nudges += 1;
      },
    });

    expect(nudges).toBe(0);
  });
});
