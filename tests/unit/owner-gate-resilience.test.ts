import { beforeEach, describe, expect, it } from 'vitest';
import {
  definitiveOwner,
  resolveOwnerGate,
  runOwnerGate,
  type OwnerGate,
  type OwnerGateDeps,
} from '../../src/features/auth/owner-gate';
import type { MembershipLookup } from '../../src/data/repos/membership';
import { clearOwnerMemory, readOwnerMemory, writeOwnerMemory } from '../../src/infra/owner-memory';

/**
 * بوابة المالك ما تتعلّقش: أي رفض أو تعليق بينتهي بحالة معرّفة، وآخر قرار
 * نهائي بيتفضل معروف للجلسة. الفشل ما بيرقّيش كاشير لمالك، والقرار النهائي
 * (كاشير/مفيش/مكرر/موقوف) بيلغي أي ذاكرة مالك.
 */
const OWNER = '4fc84523-0819-4515-a429-03a4b8e267dc';
const CASHIER = '1d07cfb2-3f8a-409f-9dd8-68fd8c61c60d';
const HOUR = 60 * 60 * 1000;

function membership(
  role: 'owner' | 'cashier',
  overrides: Partial<{ active: boolean; removed_at: string | null }> = {},
): MembershipLookup {
  return {
    status: 'ok',
    membership: {
      shop_id: '454a446a-de1b-4e95-8f8b-bd2de35b569f',
      display_name: 'عبده أيمن',
      role,
      active: true,
      removed_at: null,
      pin_reset_at: null,
      ...overrides,
    },
  };
}

function deps(overrides: Partial<OwnerGateDeps> = {}): OwnerGateDeps {
  return {
    currentUserId: async () => OWNER,
    peek: () => null,
    lookup: async () => membership('owner'),
    readMemory: readOwnerMemory,
    writeMemory: writeOwnerMemory,
    watchdogMs: 50,
    ...overrides,
  };
}

/** بيشغّل البوابة ويرجّع كل الحالات اللي ظهرت في الشريط + الحالة النهائية. */
async function settle(input: OwnerGateDeps): Promise<{ gates: OwnerGate[]; final: OwnerGate }> {
  const gates: OwnerGate[] = [];
  const final = await runOwnerGate(input, (gate) => gates.push(gate));
  return { gates, final };
}

describe('بوابة المالك: ما تتعلّقش على «بنتأكد»', () => {
  beforeEach(() => {
    clearOwnerMemory();
  });

  it('انتظار ثم مالك: الشريط بيمشي من checking لـ owner', async () => {
    const { gates, final } = await settle(deps());
    expect(gates).toEqual(['checking', 'owner']);
    expect(final).toBe('owner');
  });

  it('وعد مرفوض بينتهي بحالة «خطأ» بدل ما البوابة تفضل معلّقة', async () => {
    const { final } = await settle(deps({ lookup: () => Promise.reject(new Error('network')) }));
    expect(final).toBe('error');
  });

  it('فحص بيرمي استثناء متزامن بينتهي برضه', async () => {
    const { final } = await settle(
      deps({
        lookup: () => {
          throw new Error('sync boom');
        },
      }),
    );
    expect(final).toBe('error');
  });

  it('فحص معلّق للأبد: المهلة بتحسم لخطأ', async () => {
    const { final } = await settle(
      deps({ lookup: () => new Promise<MembershipLookup>(() => {}), watchdogMs: 10 }),
    );
    expect(final).toBe('error');
  });

  it('فشل قراءة الجلسة نفسها = «ما عرفناش» مع طريق رجوع، مش «مش مالك»', async () => {
    const { final } = await settle(
      deps({
        currentUserId: async () => {
          throw new Error('storage blocked');
        },
      }),
    );
    expect(final).toBe('error');
  });

  it('مفيش جلسة خالص: مفيش تاب مالك ومفيش بطاقة إعادة محاولة', async () => {
    const { final } = await settle(deps({ currentUserId: async () => null }));
    expect(final).toBe('denied');
  });
});

describe('بوابة المالك: الذاكرة بدل «مش مالك»', () => {
  beforeEach(() => {
    clearOwnerMemory();
  });

  it('خطأ ومع ذاكرة مالك: التاب بيفضل ظاهر', async () => {
    writeOwnerMemory(OWNER, true);
    const { final } = await settle(deps({ lookup: async () => ({ status: 'error' }) }));
    expect(final).toBe('owner');
  });

  it('خطأ من غير ذاكرة: أدوات المالك ما تظهرش، وفيه رابط لإعادة المحاولة', async () => {
    const { final } = await settle(deps({ lookup: async () => ({ status: 'error' }) }));
    expect(final).toBe('error');
  });

  it('الفحص الشغال بياخد الذاكرة فورًا بدل ما يبدأ بـ«مش مالك»', async () => {
    writeOwnerMemory(OWNER, true);
    const { gates } = await settle(deps());
    expect(gates[0]).toBe('owner');
  });

  it('كاشير مؤكد بينزّل ذاكرة المالك ويمسح التاب', async () => {
    writeOwnerMemory(OWNER, true);
    const { final } = await settle(deps({ lookup: async () => membership('cashier') }));
    expect(final).toBe('denied');
    expect(readOwnerMemory(OWNER)).toBe(false);
  });

  it('مالك مؤكد بيتحفظ للجلسة، فأول خطأ بعده ما بيطردوش', async () => {
    await settle(deps());
    expect(readOwnerMemory(OWNER)).toBe(true);
    const { final } = await settle(deps({ lookup: async () => ({ status: 'error' }) }));
    expect(final).toBe('owner');
  });

  it('ذاكرة حساب تاني ما بتنفعش: مفيش ترقية بالغلط', async () => {
    writeOwnerMemory(CASHIER, true);
    const { final } = await settle(deps({ lookup: async () => ({ status: 'error' }) }));
    expect(final).toBe('error');
  });
});

describe('قرار البوابة من الفحص والذاكرة', () => {
  it('القرار النهائي بس هو اللي بيرقّي أو بينزّل', () => {
    expect(definitiveOwner(membership('owner'))).toBe(true);
    expect(definitiveOwner(membership('cashier'))).toBe(false);
    expect(definitiveOwner(membership('owner', { active: false }))).toBe(false);
    expect(definitiveOwner(membership('owner', { removed_at: '2026-12-23T00:00:00Z' }))).toBe(
      false,
    );
    expect(definitiveOwner({ status: 'none' })).toBe(false);
    expect(definitiveOwner({ status: 'duplicate' })).toBe(false);
    expect(definitiveOwner({ status: 'error' })).toBeNull();
  });

  it('الذاكرة بتغطي الانتظار والفشل، والقرار النهائي بيغلبها في الاتجاهين', () => {
    expect(resolveOwnerGate(null, true)).toBe('owner');
    expect(resolveOwnerGate(null, false)).toBe('denied');
    expect(resolveOwnerGate(null, null)).toBe('checking');
    expect(resolveOwnerGate({ status: 'error' }, true)).toBe('owner');
    expect(resolveOwnerGate({ status: 'error' }, false)).toBe('denied');
    expect(resolveOwnerGate({ status: 'error' }, null)).toBe('error');
    expect(resolveOwnerGate(membership('cashier'), true)).toBe('denied');
    expect(resolveOwnerGate(membership('owner'), false)).toBe('owner');
    expect(resolveOwnerGate({ status: 'none' }, true)).toBe('denied');
    expect(resolveOwnerGate({ status: 'duplicate' }, true)).toBe('denied');
  });
});

describe('ذاكرة بوابة المالك', () => {
  beforeEach(() => {
    clearOwnerMemory();
  });

  it('بتتحفظ وتتقري بعد إعادة التحميل في نفس التاب', () => {
    writeOwnerMemory(OWNER, true, 1_000);
    expect(readOwnerMemory(OWNER, 2_000)).toBe(true);
  });

  it('حساب تاني على نفس الجهاز ما يورثش قرار المالك', () => {
    writeOwnerMemory(OWNER, true, 1_000);
    expect(readOwnerMemory(CASHIER, 2_000)).toBeNull();
  });

  it('القرار القديم بيسقط بعد 12 ساعة', () => {
    writeOwnerMemory(OWNER, true, 0);
    expect(readOwnerMemory(OWNER, 12 * HOUR)).toBe(true);
    expect(readOwnerMemory(OWNER, 12 * HOUR + 1)).toBeNull();
  });

  it('من غير مستخدم مفيش ذاكرة', () => {
    writeOwnerMemory(OWNER, true, 0);
    expect(readOwnerMemory(null, 0)).toBeNull();
  });

  it('المسح بيرجّع الحالة لصفر (خروج/دخول حساب تاني)', () => {
    writeOwnerMemory(OWNER, true, 0);
    clearOwnerMemory();
    expect(readOwnerMemory(OWNER, 0)).toBeNull();
  });
});
