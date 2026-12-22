import { describe, expect, it } from 'vitest';
import {
  dropCashier,
  sortCashiers,
  statusLabelKey,
  upsertCashier,
} from '../../src/features/owner/cashiers';
import {
  interpretManageResponse,
  manageRejectionKey,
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
    expect(interpretManageResponse({ status: 'error' }, false).outcome).toBe('retry');
  });

  it('كل كود رفض ليه نص عربي، والمجهول بيرجع لنص عام', () => {
    expect(manageRejectionKey('owner_only')).toBe('manageRejectOwnerOnly');
    expect(manageRejectionKey('target_not_cashier')).toBe('manageRejectTargetNotCashier');
    expect(manageRejectionKey('duplicate_email')).toBe('manageRejectDuplicateEmail');
    expect(manageRejectionKey('something_new')).toBe('manageRejectUnknown');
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
