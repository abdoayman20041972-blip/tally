import { describe, expect, it } from 'vitest';
import {
  adminKindFor,
  buildAdminPayload,
  interpretApplyResult,
  isAdminTable,
  mergeAdminData,
  rejectionKey,
} from '../../src/data/admin-ops';

const OP = '11111111-2222-4333-8444-555555555555';
const AT = '2026-12-22T00:00:00.000Z';

describe('تحويل الكتابات الإدارية لـapply_operation (بند 3)', () => {
  it('الجداول التلاتة بس هي الإدارية', () => {
    expect(isAdminTable('devices')).toBe(true);
    expect(isAdminTable('settings')).toBe(true);
    expect(isAdminTable('cashier_permissions')).toBe(true);
    expect(isAdminTable('poc_notes')).toBe(false);
    expect(isAdminTable('sales')).toBe(false);
  });

  it('PUT على devices = register_device، وPATCH = rename_device', () => {
    expect(
      buildAdminPayload(
        { table: 'devices', id: 'd1', op: 'PUT', opData: { code: 'A1', name: ' جهاز 1 ' } },
        OP,
        AT,
      ),
    ).toEqual({
      kind: 'register_device',
      op_id: OP,
      device_code: 'A1',
      name: 'جهاز 1',
      performed_at: AT,
    });
    expect(
      buildAdminPayload({ table: 'devices', id: 'd1', op: 'PUT', opData: { code: 'A1' } }, OP, AT),
    ).toBeNull();
  });

  it('الإعداد بيتحول لـobject، والنص الغلط بيترفض', () => {
    expect(
      buildAdminPayload(
        { table: 'settings', id: 's1', op: 'PUT', opData: { key: 'k', value: '{"a":1}' } },
        OP,
        AT,
      ),
    ).toMatchObject({ kind: 'update_setting', key: 'k', value: { a: 1 } });
    expect(
      buildAdminPayload(
        { table: 'settings', id: 's1', op: 'PUT', opData: { key: 'k', value: 'not json' } },
        OP,
        AT,
      ),
    ).toBeNull();
    expect(
      buildAdminPayload(
        { table: 'settings', id: 's1', op: 'PUT', opData: { key: 'k', value: '[1]' } },
        OP,
        AT,
      ),
    ).toBeNull();
  });

  it('PATCH على devices = rename_device، وPUT = register_device', () => {
    expect(adminKindFor('devices', 'PUT')).toBe('register_device');
    expect(adminKindFor('devices', 'PATCH')).toBe('rename_device');
  });

  it('PATCH الناقص بيتكمّل من الصف المحلي', () => {
    const merged = mergeAdminData({ name: 'اسم جديد' }, { id: 'd1', code: 'A1', name: 'قديم' });
    expect(merged).toMatchObject({ code: 'A1', name: 'اسم جديد' });
    expect(
      buildAdminPayload({ table: 'devices', id: 'd1', op: 'PATCH', opData: merged }, OP, AT),
    ).toMatchObject({ kind: 'rename_device', device_code: 'A1', name: 'اسم جديد' });
  });

  it('أكواد الرفض ليها مفاتيح ترجمة', () => {
    expect(rejectionKey('owner_only')).toBe('rejectOwnerOnly');
    expect(rejectionKey('device_code_taken')).toBe('rejectDeviceCodeTaken');
    expect(rejectionKey('حاجة غريبة')).toBe('rejectUnknown');
  });

  it('الصلاحية allowed بتتحول boolean', () => {
    expect(
      buildAdminPayload(
        {
          table: 'cashier_permissions',
          id: 'p1',
          op: 'PATCH',
          opData: { action: 'manage_expenses', allowed: 1 },
        },
        OP,
        AT,
      ),
    ).toMatchObject({ kind: 'set_cashier_permission', action: 'manage_expenses', allowed: true });
    expect(
      buildAdminPayload(
        {
          table: 'cashier_permissions',
          id: 'p1',
          op: 'PATCH',
          opData: { action: 'manage_expenses', allowed: 0 },
        },
        OP,
        AT,
      ),
    ).toMatchObject({ allowed: false });
  });
});

describe('قراءة رد apply_operation', () => {
  it('applied → خلص', () => {
    expect(interpretApplyResult({ status: 'applied' }).outcome).toBe('ok');
  });

  it('review → مقبولة للمالك مش فشل', () => {
    expect(interpretApplyResult({ status: 'review', reason: 'server_error' })).toEqual({
      outcome: 'review',
      reason: 'server_error',
    });
  });

  it('rejected → نهائي برسالة', () => {
    expect(interpretApplyResult({ status: 'rejected', reason: 'owner_only' })).toEqual({
      outcome: 'rejected',
      reason: 'owner_only',
    });
  });

  it('رد فاضي أو غير متوقع → إعادة محاولة', () => {
    expect(interpretApplyResult(null).outcome).toBe('retry');
    expect(interpretApplyResult({ status: 'weird' }).outcome).toBe('retry');
  });
});
