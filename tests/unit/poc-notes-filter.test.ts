import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * الجهاز بيستقبل صفوف كل المحلات، لأن استريم المرحلة 0 مفتوح
 * (`SELECT * FROM poc_notes`) والنسخ مش بيطبق RLS. القراءة المحلية لازم تفلتر
 * بالمحل، وإلا حساب تاني على نفس الجهاز يشوف نصوص حساب قبله.
 *
 * القاعدة الوهمية هنا **بتنفّذ الفلتر** لو الاستعلام فيه `WHERE shop_id = ?`،
 * وبترجّع كل الصفوف لو مفيش — يعني لو الفلتر اتشال من الكود، الاختبار يقع.
 */
const ROWS = [
  { id: 'a1', shop_id: 'shop-a', body: 'نص الحساب الأول', created_at: '2026-12-21T21:52:00Z' },
  {
    id: 'a2',
    shop_id: 'shop-a',
    body: 'بسم الله الرحمن الرحيم',
    created_at: '2026-12-21T21:47:00Z',
  },
  { id: 'b1', shop_id: 'shop-b', body: 'نص الحساب التاني', created_at: '2026-12-21T22:10:00Z' },
];

const calls: Array<{ sql: string; params: unknown[] }> = [];

function fakeDb() {
  return {
    getAll: (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      const scoped = /where\s+shop_id\s*=\s*\?/i.test(sql);
      const rows = scoped ? ROWS.filter((row) => row.shop_id === params[0]) : ROWS;
      const limit =
        typeof params[scoped ? 1 : 0] === 'number' ? (params[scoped ? 1 : 0] as number) : 50;
      return Promise.resolve(
        rows
          .slice()
          .sort((x, y) => y.created_at.localeCompare(x.created_at))
          .slice(0, limit)
          .map(({ id, body, created_at }) => ({ id, body, created_at })),
      );
    },
  };
}

vi.mock('../../src/data/db', () => ({ getDb: () => fakeDb() }));

const { listNotes } = await import('../../src/data/repos/poc-notes');

describe('قراءة النصوص محصورة في المحل', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('حساب B ما بيشوفش نصوص حساب A على نفس الجهاز', async () => {
    const notes = await listNotes('shop-b');
    expect(notes.map((note) => note.id)).toEqual(['b1']);
    expect(notes.some((note) => note.body.includes('بسم الله'))).toBe(false);
  });

  it('الاستعلام نفسه بيفلتر بالمحل وبيمرّر المحل كأول بارامتر', async () => {
    await listNotes('shop-a');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.sql).toMatch(/where\s+shop_id\s*=\s*\?/i);
    expect(calls[0]?.params[0]).toBe('shop-a');
  });

  it('مش داخل بمحل: مفيش صفوف ومفيش استعلام أصلاً', async () => {
    await expect(listNotes('')).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('الحد الأقصى بيتطبق بعد الفلتر', async () => {
    await expect(listNotes('shop-a', 1)).resolves.toHaveLength(1);
  });
});
