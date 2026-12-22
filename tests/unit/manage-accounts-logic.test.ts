import { describe, expect, it } from 'vitest';
import {
  callerIsOwner,
  decide,
  isAction,
  memberStatus,
  needsTarget,
  parseCreate,
  removalPatch,
  toPublicMember,
  type Member,
} from '../../supabase/functions/manage-accounts/logic';

const SHOP = 'a1111111-1111-4111-8111-111111111111';
const OTHER_SHOP = 'b2222222-2222-4222-8222-222222222222';

function member(overrides: Partial<Member> = {}): Member {
  return {
    id: 'm1',
    user_id: 'u1',
    shop_id: SHOP,
    display_name: 'كاشير',
    role: 'cashier',
    active: true,
    removed_at: null,
    ...overrides,
  };
}

const owner = member({ id: 'owner-row', user_id: 'owner', role: 'owner' });
const cashier = member({ id: 'cashier-row', user_id: 'cashier' });

describe('إدارة الحسابات: مين يقدر يعمل إيه (خطة 7.8)', () => {
  it('الإجراءات السبعة بس مقبولة', () => {
    for (const action of [
      'list',
      'create',
      'set_password',
      'reset_pin',
      'disable',
      'enable',
      'remove',
    ]) {
      expect(isAction(action)).toBe(true);
    }
    expect(isAction('delete_user')).toBe(false);
    expect(isAction('')).toBe(false);
    expect(isAction(null)).toBe(false);
    expect(isAction(7)).toBe(false);
  });

  it('list وcreate مش محتاجين هدف، والباقي محتاج', () => {
    expect(needsTarget('list')).toBe(false);
    expect(needsTarget('create')).toBe(false);
    for (const action of ['set_password', 'reset_pin', 'disable', 'enable', 'remove'] as const) {
      expect(needsTarget(action)).toBe(true);
    }
  });

  it('المالك النشط بس هو مالك', () => {
    expect(callerIsOwner(owner)).toBe(true);
    expect(callerIsOwner(null)).toBe(false);
    expect(callerIsOwner(cashier)).toBe(false);
    expect(callerIsOwner(member({ role: 'owner', active: false }))).toBe(false);
    expect(callerIsOwner(member({ role: 'owner', removed_at: '2026-12-22T00:00:00.000Z' }))).toBe(
      false,
    );
  });

  it('الكاشير ما يقدرش يعمل أي إجراء — حتى list', () => {
    for (const action of [
      'list',
      'create',
      'set_password',
      'reset_pin',
      'disable',
      'enable',
      'remove',
    ] as const) {
      expect(decide(action, cashier, cashier)).toEqual({ allowed: false, reason: 'owner_only' });
    }
    expect(decide('list', null, null)).toEqual({ allowed: false, reason: 'owner_only' });
  });

  it('المالك بيقدر list وcreate من غير هدف', () => {
    expect(decide('list', owner, null)).toEqual({ allowed: true });
    expect(decide('create', owner, null)).toEqual({ allowed: true });
  });

  it('إجراء على كاشير من غير هدف = مش موجود', () => {
    expect(decide('disable', owner, null)).toEqual({ allowed: false, reason: 'target_not_found' });
  });

  it('هدف من محل تاني = مش موجود (ما نأكدش وجوده في محل تاني)', () => {
    expect(decide('disable', owner, member({ shop_id: OTHER_SHOP }))).toEqual({
      allowed: false,
      reason: 'target_not_found',
    });
  });

  it('الإجراءات دي على الكاشيرين بس — مش على مالك تاني', () => {
    const otherOwner = member({ id: 'owner-2', user_id: 'owner-2', role: 'owner' });
    expect(decide('disable', owner, otherOwner)).toEqual({
      allowed: false,
      reason: 'target_not_cashier',
    });
    expect(decide('remove', owner, otherOwner)).toEqual({
      allowed: false,
      reason: 'target_not_cashier',
    });
  });

  it('ما ينفعش المالك يعمل إجراء على نفسه', () => {
    expect(decide('disable', owner, owner)).toEqual({ allowed: false, reason: 'target_is_self' });
  });

  it('مالك + كاشير في نفس المحل = مسموح', () => {
    for (const action of ['set_password', 'reset_pin', 'disable', 'enable', 'remove'] as const) {
      expect(decide(action, owner, cashier)).toEqual({ allowed: true });
    }
  });

  it('الإزالة بتظبط active وremoved_at مع بعض (0015)', () => {
    expect(removalPatch('2026-12-22T10:00:00.000Z')).toEqual({
      active: false,
      removed_at: '2026-12-22T10:00:00.000Z',
    });
  });

  it('حالة العضو من الصف', () => {
    expect(memberStatus({ active: true, removed_at: null })).toBe('active');
    expect(memberStatus({ active: false, removed_at: null })).toBe('disabled');
    expect(memberStatus({ active: false, removed_at: '2026-12-22T00:00:00.000Z' })).toBe('removed');
    expect(memberStatus({ active: true, removed_at: '2026-12-22T00:00:00.000Z' })).toBe('removed');
  });

  it('الشكل اللي بيرجع للكلاينت فيه الحالة والإيميل ومفيش أي سر', () => {
    expect(toPublicMember(cashier, 'cashier@test.local')).toEqual({
      id: 'cashier-row',
      user_id: 'cashier',
      display_name: 'كاشير',
      role: 'cashier',
      status: 'active',
      email: 'cashier@test.local',
    });
  });
});

describe('إنشاء كاشير: إيميل من المالك واسم ظاهر', () => {
  it('إيميل غلط مرفوض', () => {
    expect(parseCreate({ email: 'not-an-email', display_name: 'سامي' })).toEqual({
      ok: false,
      reason: 'bad_email',
    });
    expect(parseCreate({ email: '', display_name: 'سامي' })).toEqual({
      ok: false,
      reason: 'bad_email',
    });
    expect(parseCreate({ display_name: 'سامي' })).toEqual({ ok: false, reason: 'bad_email' });
  });

  it('اسم فاضي أو طويل مرفوض', () => {
    expect(parseCreate({ email: 'a@b.co', display_name: '   ' })).toEqual({
      ok: false,
      reason: 'bad_name',
    });
    expect(parseCreate({ email: 'a@b.co', display_name: 'x'.repeat(61) })).toEqual({
      ok: false,
      reason: 'bad_name',
    });
  });

  it('بيقص المسافات وبيرجّع القيم النضيفة', () => {
    expect(parseCreate({ email: '  cashier@test.local ', display_name: ' سامي ' })).toEqual({
      ok: true,
      email: 'cashier@test.local',
      display_name: 'سامي',
    });
  });
});
