/**
 * ترتيب الطابور لما عمليتين يتكتبوا في نفس الميلي ثانية (مراجعة ميوز، ع-19).
 *
 * الترتيب بـ`created_at`، والجداول WITHOUT ROWID فمفيش rowid، و`op_id` UUID
 * عشوائي. `insertOp` بقى بيزوّد ميلي على الأقل على آخر ختم، فالترتيب بيبقى
 * ترتيب الإدخال حتى لو الساعة متجمّدة.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insertOp, listQueued } from '../../src/data/repos/pending-ops';
import { fakeTx } from './fake-queue-db';

describe('ترتيب الطابور في نفس الميلي ثانية (ع-19)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T10:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('عمليتان في نفس الميلي ثانية بيفضلوا بترتيب الإدخال مش ترتيب المعرّف', async () => {
    const store: Record<string, Record<string, unknown>[]> = {};
    const tx = fakeTx(store);
    const base = {
      kind: 'add_sale_line',
      performedAt: '2026-12-25T10:00:00.000Z',
      payload: {},
      before: {},
      targets: [],
    };

    await insertOp(tx, { ...base, opId: 'op-b' });
    await insertOp(tx, { ...base, opId: 'op-a' });

    const queued = await listQueued(tx);
    expect(queued.map((op) => op.opId)).toEqual(['op-b', 'op-a']);
  });
});
