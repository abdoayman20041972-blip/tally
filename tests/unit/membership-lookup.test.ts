import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * فحص العضوية لازم يرجّع صف المستخدم نفسه، مش صفوف المحل.
 *
 * العميل الوهمي هنا بيحاكي PostgREST مع سياسة القراءة الحقيقية (0013):
 * المالك بيشوف صفوف محله كلها، والفلتر هو اللي بيحدد الصف اللي بيرجع. من غير
 * الفلتر maybeSingle بترمي PGRST116 مع أول كاشير في المحل، والمستخدم يشوف
 * «الحساب ده مشاله المالك» وهو مالك نشط. الاختبار الأول هو الحالة دي بالظبط.
 */
interface Row {
  user_id: string;
  shop_id: string;
  display_name: string;
  role: 'owner' | 'cashier';
  active: boolean;
  removed_at: string | null;
  pin_reset_at: string | null;
}

interface Builder {
  select(): Builder;
  eq(column: string, value: string): Builder;
  maybeSingle(): Promise<{ data: Row | null; error: { code: string; message: string } | null }>;
}

const OWNER = '4fc84523-0819-4515-a429-03a4b8e267dc';
const CASHIER = '1d07cfb2-3f8a-409f-9dd8-68fd8c61c60d';

const state = vi.hoisted(() => ({ visible: [] as Row[], userId: null as string | null }));

vi.mock('../../src/data/supabase', () => {
  function builder(): Builder {
    let rows = state.visible.slice();
    const api: Builder = {
      select: () => api,
      eq: (column, value) => {
        rows = rows.filter(
          (row) => String((row as unknown as Record<string, unknown>)[column]) === value,
        );
        return api;
      },
      maybeSingle: async () => {
        if (rows.length > 1) {
          return {
            data: null,
            error: {
              code: 'PGRST116',
              message: 'Cannot coerce the result to a single JSON object',
            },
          };
        }
        return { data: rows[0] ?? null, error: null };
      },
    };
    return api;
  }
  return {
    supabase: {
      auth: {
        getSession: async () => ({
          data: { session: state.userId ? { user: { id: state.userId } } : null },
        }),
      },
      from: () => builder(),
    },
  };
});

const { invalidateMyMembership, lookupMyMembership } =
  await import('../../src/data/repos/membership');

function row(overrides: Partial<Row> & Pick<Row, 'user_id'>): Row {
  return {
    shop_id: '454a446a-de1b-4e95-8f8b-bd2de35b569f',
    display_name: 'بدون اسم',
    role: 'cashier',
    active: true,
    removed_at: null,
    pin_reset_at: null,
    ...overrides,
  };
}

const ownerRow = row({ user_id: OWNER, role: 'owner', display_name: 'عبده أيمن' });
const cashierRow = row({ user_id: CASHIER, role: 'cashier', display_name: 'Abdo nawar' });

describe('فحص العضوية: صف المستخدم مش صفوف المحل', () => {
  beforeEach(() => {
    state.visible = [];
    state.userId = OWNER;
    invalidateMyMembership();
  });

  it('مالك نشط في محل فيه كاشير: بيرجّع صفه هو، مش duplicate', async () => {
    state.visible = [ownerRow, cashierRow];

    await expect(lookupMyMembership()).resolves.toEqual({
      status: 'ok',
      membership: expect.objectContaining({ role: 'owner', removed_at: null }),
    });
  });

  it('كاشير في نفس المحل: بيرجّع صفه هو', async () => {
    state.userId = CASHIER;
    state.visible = [cashierRow];

    await expect(lookupMyMembership()).resolves.toEqual({
      status: 'ok',
      membership: expect.objectContaining({ role: 'cashier' }),
    });
  });

  it('مفيش صف للمستخدم = none (مش duplicate)', async () => {
    state.visible = [cashierRow];

    await expect(lookupMyMembership()).resolves.toEqual({ status: 'none' });
  });

  it('نفس الحساب في أكتر من محل = duplicate، وهي الحالة الوحيدة اللي بتوصل للرسالة', async () => {
    state.visible = [ownerRow, row({ user_id: OWNER, role: 'owner', shop_id: 'shop-second' })];

    await expect(lookupMyMembership()).resolves.toEqual({ status: 'duplicate' });
  });

  it('صف مشال بيرجع بالحالة مشالة زي ما هو', async () => {
    state.visible = [{ ...ownerRow, removed_at: '2026-12-20T10:00:00.000Z' }];

    await expect(lookupMyMembership()).resolves.toEqual({
      status: 'ok',
      membership: expect.objectContaining({ removed_at: '2026-12-20T10:00:00.000Z' }),
    });
  });
});
