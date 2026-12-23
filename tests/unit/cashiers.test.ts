import { describe, expect, it } from 'vitest';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import {
  dropCashier,
  memberTagKey,
  sortCashiers,
  statusLabelKey,
  upsertCashier,
} from '../../src/features/owner/cashiers';
import {
  interpretManageResponse,
  manageRejectionKey,
  readErrorBody,
  type ManagedMember,
} from '../../src/app/manage-accounts';
import { isOwnerMembership } from '../../src/domain/auth';

function cashier(overrides: Partial<ManagedMember> = {}): ManagedMember {
  return {
    id: 'm1',
    user_id: 'u1',
    display_name: 'سامي',
    role: 'cashier',
    status: 'active',
    email: 'sami@test.local',
    ...overrides,
  };
}

describe('قايمة الكاشيرين (بند 6)', () => {
  it('الشغالين الأول وبعدين الموقوفين، وكل مجموعة بالاسم', () => {
    const list = [
      cashier({ id: '1', display_name: 'ب', status: 'disabled' }),
      cashier({ id: '2', display_name: 'ج', status: 'active' }),
      cashier({ id: '3', display_name: 'أ', status: 'active' }),
    ];
    expect(sortCashiers(list).map((item) => item.id)).toEqual(['3', '2', '1']);
  });

  it('التحديث بيمسح النسخة القديمة ويحط الجديدة في مكانها', () => {
    const list = [cashier({ id: '1', display_name: 'أ' }), cashier({ id: '2', display_name: 'ب' })];
    const next = upsertCashier(list, cashier({ id: '2', display_name: 'ب', status: 'disabled' }));
    expect(next).toHaveLength(2);
    expect(next[1]?.status).toBe('disabled');
  });

  it('الإزالة بتشيل الصف من القايمة', () => {
    const list = [cashier({ id: '1' }), cashier({ id: '2' })];
    expect(dropCashier(list, '1').map((item) => item.id)).toEqual(['2']);
  });

  it('وسم المالك دوره، والكاشير حالته', () => {
    expect(memberTagKey(cashier({ role: 'owner', status: 'active' }))).toBe('cashiersRoleOwner');
    expect(memberTagKey(cashier({ status: 'disabled' }))).toBe('cashiersStatusDisabled');
  });

  it('نص الحالة من الكود', () => {
    expect(statusLabelKey('active')).toBe('cashiersStatusActive');
    expect(statusLabelKey('disabled')).toBe('cashiersStatusDisabled');
    expect(statusLabelKey('removed')).toBe('cashiersStatusRemoved');
  });
});

describe('قراءة رد إدارة الحسابات', () => {
  it('ok برضه لما مفيش أي حاجة تانية', () => {
    expect(interpretManageResponse({ status: 'ok' }, false).outcome).toBe('ok');
  });

  it('rejected بكود السبب', () => {
    const result = interpretManageResponse({ status: 'rejected', reason: 'owner_only' }, false);
    expect(result.outcome).toBe('rejected');
    expect(result.reason).toBe('owner_only');
  });

  it('فشل الشبكة أو رد غير متوقع = إعادة محاولة، مش رفض', () => {
    expect(interpretManageResponse(null, true).outcome).toBe('retry');
    expect(interpretManageResponse(null, false).outcome).toBe('retry');
    expect(interpretManageResponse({}, false).outcome).toBe('retry');
  });

  it('500 من الدالة = خطأ سيرفر بنصه، مش «مفيش نت»', () => {
    expect(interpretManageResponse({ status: 'error', reason: 'server_error' }, false)).toEqual({
      outcome: 'rejected',
      reason: 'server_error',
      data: { status: 'error', reason: 'server_error' },
    });
    expect(interpretManageResponse({ status: 'error' }, false).reason).toBe('server_error');
  });

  it('كل كود رفض ليه نص عربي، والمجهول بيرجع لنص عام', () => {
    expect(manageRejectionKey('owner_only')).toBe('manageRejectOwnerOnly');
    expect(manageRejectionKey('target_not_cashier')).toBe('manageRejectTargetNotCashier');
    expect(manageRejectionKey('duplicate_email')).toBe('manageRejectDuplicateEmail');
    expect(manageRejectionKey('something_new')).toBe('manageRejectUnknown');
  });
});

describe('ردود 4xx/5xx: السبب من الدالة، مش «مفيش نت»', () => {
  it('جسم 500 بيتقرا من FunctionsHttpError وبيوصل بنصه', async () => {
    const response = new Response(JSON.stringify({ status: 'error', reason: 'server_error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
    const body = await readErrorBody(new FunctionsHttpError(response));
    expect(body).toEqual({ status: 'error', reason: 'server_error' });
    expect(interpretManageResponse(body, false)).toEqual({
      outcome: 'rejected',
      reason: 'server_error',
      data: body,
    });
    expect(manageRejectionKey('server_error')).toBe('manageRejectServerError');
  });

  it('401 بيرجّع no_session بدل الشبكة', async () => {
    const response = new Response(JSON.stringify({ status: 'rejected', reason: 'no_session' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
    const body = await readErrorBody(new FunctionsHttpError(response));
    expect(interpretManageResponse(body, false)).toEqual({
      outcome: 'rejected',
      reason: 'no_session',
      data: body,
    });
    expect(manageRejectionKey('no_session')).toBe('manageRejectNoSession');
  });

  it('جسم مش JSON أو خطأ شبكة = إعادة محاولة', async () => {
    expect(
      await readErrorBody(new FunctionsHttpError(new Response('<html>', { status: 502 }))),
    ).toBeNull();
    expect(await readErrorBody(new FunctionsFetchError(new TypeError('offline')))).toBeNull();
    expect(await readErrorBody(new Error('not a functions error'))).toBeNull();
    expect(interpretManageResponse(null, true).outcome).toBe('retry');
  });
});

describe('شرط المالك في الواجهة (نفس شرط الدالة)', () => {
  it('owner + active + مش مشال بس', () => {
    expect(isOwnerMembership({ role: 'owner', active: true, removed_at: null })).toBe(true);
    expect(isOwnerMembership({ role: 'owner', active: false, removed_at: null })).toBe(false);
    expect(
      isOwnerMembership({ role: 'owner', active: true, removed_at: '2026-12-22T00:00:00.000Z' }),
    ).toBe(false);
    expect(isOwnerMembership({ role: 'cashier', active: true, removed_at: null })).toBe(false);
    expect(isOwnerMembership(null)).toBe(false);
  });
});
