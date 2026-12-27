/**
 * الأنواع الإدارية على البوابة (كانت المرحلة 1، بند 2 من المرحلة 2).
 * نفس مفاتيح 0031 بالحرف.
 */
import type { OpSpec } from './types';
import { bool, text, updateRow } from './helpers';

const setCashierPermission: OpSpec = {
  kind: 'set_cashier_permission',
  tables: ['cashier_permissions'],
  touched: () => ['allowed'],
  payload: (values) => {
    const action = text(values.action);
    const allowed = bool(values.allowed);
    if (!action || allowed === null) return null;
    return { action, allowed };
  },
  targets: async (tx, values) => {
    const row = await tx.getOptional<{ id: string }>(
      'SELECT id FROM cashier_permissions WHERE action = ? LIMIT 1',
      [values.action],
    );
    return row ? [{ table: 'cashier_permissions', id: row.id }] : [];
  },
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        allowed: values.allowed === true ? 1 : 0,
        updated_at: new Date().toISOString(),
      });
    }
  },
};

const setMemberLogAccess: OpSpec = {
  kind: 'set_member_log_access',
  tables: ['shop_members'],
  touched: () => ['can_view_all_logs'],
  payload: (values) => {
    const memberId = text(values.member_id);
    const allowed = bool(values.allowed);
    if (!memberId || allowed === null) return null;
    return { member_id: memberId, allowed };
  },
  targets: async (_tx, values) => [{ table: 'shop_members', id: String(values.member_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        can_view_all_logs: values.allowed === true ? 1 : 0,
      });
    }
  },
};

const updateSetting: OpSpec = {
  kind: 'update_setting',
  tables: ['settings'],
  touched: () => ['value'],
  payload: (values) => {
    const key = text(values.key);
    const value = values.value;
    if (!key || !value || typeof value !== 'object' || Array.isArray(value)) return null;
    return { key, value };
  },
  targets: async (tx, values) => {
    const row = await tx.getOptional<{ id: string }>(
      'SELECT id FROM settings WHERE key = ? LIMIT 1',
      [values.key],
    );
    return row ? [{ table: 'settings', id: row.id }] : [];
  },
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { value: JSON.stringify(values.value) });
    }
  },
};

/**
 * إعادة ربط جهاز بعضو (0075): الكتابة المحلية على `devices.member_id` زي
 * السيرفر، والصف بيتحدد بكود الجهاز لأن الشاشة بتعرف الكود مش المعرّف.
 */
const rebindDevice: OpSpec = {
  kind: 'rebind_device',
  tables: ['devices'],
  touched: () => ['member_id'],
  payload: (values) => {
    const code = text(values.device_code);
    const memberId = text(values.member_id);
    if (!code || !memberId) return null;
    return { device_code: code, member_id: memberId };
  },
  targets: async (tx, values) => {
    const row = await tx.getOptional<{ id: string }>(
      'SELECT id FROM devices WHERE code = ? LIMIT 1',
      [text(values.device_code)],
    );
    return row ? [{ table: 'devices', id: row.id }] : [];
  },
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { member_id: text(values.member_id) });
    }
  },
};

export const ADMIN_SPECS: OpSpec[] = [
  setCashierPermission,
  setMemberLogAccess,
  updateSetting,
  rebindDevice,
];
