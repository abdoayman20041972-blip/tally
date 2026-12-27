import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OperationRow } from '../../src/domain/op-log-group';

/**
 * تجميع سجل العمليات: قسم لكل كاشير باسمه وعملياته تحته، والأحدث الأول جوه
 * كل قسم (قرار 23 ديسمبر). والقراءة نفسها مفلترة بالمحل، زي قراءة النصوص.
 */
const calls: Array<{ sql: string; params: unknown[] }> = [];

const ROWS: OperationRow[] = [
  {
    id: 'op-1',
    at: '2026-12-23T19:05:00.000Z',
    by: 'user-a',
    kind: 'rename_device',
    summary: 'اسم الجهاز A1: الجهاز الأول',
    by_name: 'كاشير 1',
  },
  {
    id: 'op-2',
    at: '2026-12-23T20:10:00.000Z',
    by: 'user-b',
    kind: 'update_setting',
    summary: 'إعداد: shop_name',
    by_name: 'كاشير 2',
  },
  {
    id: 'op-3',
    at: '2026-12-23T18:00:00.000Z',
    by: 'user-a',
    kind: 'rename_device',
    summary: 'اسم الجهاز A2: جهاز تاني',
    by_name: 'كاشير 1',
  },
];

function fakeDb() {
  return {
    getAll: (sql: string, params: unknown[]) => {
      calls.push({ sql, params });
      // القاعدة الوهمية بتفلتر بالمحل لو الاستعلام فيه `shop_id = ?` — يعني لو
      // الفلتر اتشال من الكود، صفوف محل تاني بتظهر والاختبار بيقع.
      const scoped = /where\s+o\.shop_id\s*=\s*\?/i.test(sql);
      const rows = scoped ? ROWS.filter(() => params[0] === 'shop-a') : ROWS;
      return Promise.resolve(rows);
    },
  };
}

vi.mock('../../src/data/db', () => ({ getDb: () => fakeDb() }));
vi.mock('../../src/data/supabase', () => ({ supabase: null }));

const { listOperations } = await import('../../src/data/repos/op-log');
const { groupOperations } = await import('../../src/domain/op-log-group');

describe('قراءة سجل العمليات', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('بيجيب الاسم من shop_members عن طريق op_log.by', async () => {
    await listOperations({ userId: 'user-a', shopId: 'shop-a', seeAll: true, isOwner: true });
    expect(calls).toHaveLength(1);
    const sql = calls[0]?.sql ?? '';
    expect(sql).toMatch(/from\s+op_log/i);
    expect(sql).toMatch(/join\s+shop_members/i);
    expect(sql).toMatch(/m\.user_id\s*=\s*o\."by"/i);
    expect(sql).toMatch(/m\.shop_id\s*=\s*o\.shop_id/i);
    expect(sql).toMatch(/display_name/i);
    expect(sql).toMatch(/order\s+by\s+o\.at\s+desc/i);
  });

  it('بيفلتر بالمحل ويمرّره كأول بارامتر', async () => {
    await listOperations({ userId: 'user-a', shopId: 'shop-a', seeAll: true, isOwner: true });
    expect(calls[0]?.params).toEqual(['shop-a', 'user-a', 1, 1]);
  });

  it('الكاشير من غير منح بيتفلتر على عملياته هو', async () => {
    await listOperations({ userId: 'user-b', shopId: 'shop-a', seeAll: false, isOwner: false });
    expect(calls[0]?.params).toEqual(['shop-a', 'user-b', 0, 0]);
  });

  it('الكاشير الممنوح بياخد الصفوف المشتركة بس مش صفوف المالك', async () => {
    await listOperations({ userId: 'user-b', shopId: 'shop-a', seeAll: true, isOwner: false });
    expect(calls[0]?.params).toEqual(['shop-a', 'user-b', 1, 0]);
    expect(calls[0]?.sql ?? '').toMatch(/o\.scope\s*=\s*'shared'/);
  });

  it('محل تاني ما بيرجّعش صفوف مش بتاعته', async () => {
    const rows = await listOperations({
      userId: 'user-a',
      shopId: 'shop-b',
      seeAll: true,
      isOwner: true,
    });
    expect(rows).toEqual([]);
  });
});

describe('تجميع السجل في أقسام', () => {
  it('قسم لكل كاشير، والاسم من صف العضوية', () => {
    const sections = groupOperations(ROWS);
    expect(sections.map((section) => section.name)).toEqual(['كاشير 2', 'كاشير 1']);
    expect(sections.map((section) => section.memberId)).toEqual(['user-b', 'user-a']);
  });

  it('الأحدث الأول جوه كل قسم', () => {
    const sections = groupOperations(ROWS);
    const first = sections.find((section) => section.memberId === 'user-a');
    expect(first?.rows.map((row) => row.id)).toEqual(['op-1', 'op-3']);
  });

  it('الترتيب على الوقت مش على نص الـISO', () => {
    const mixed: OperationRow[] = [
      { ...ROWS[0]!, at: '2026-12-23 17:00:00+00' },
      { ...ROWS[0]!, id: 'op-9', at: '2026-12-23T18:00:00.000Z' },
    ];
    expect(groupOperations(mixed)[0]?.rows.map((row) => row.id)).toEqual(['op-9', 'op-1']);
  });

  it('سجل فاضي = مفيش أقسام (الحالة الفاضية)', () => {
    expect(groupOperations([])).toEqual([]);
  });

  it('اسم مش متزامن بيبقى قسم باسم null', () => {
    const sections = groupOperations([{ ...ROWS[0]!, by_name: null }]);
    expect(sections[0]?.name).toBeNull();
  });
});
