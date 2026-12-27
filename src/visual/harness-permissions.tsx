/**
 * مصفوفة الصلاحيات في المعرض البصري: نفس `PermissionsView` ببيانات ثابتة.
 */
import { PermissionsView } from '../features/owner/PermissionsView';
import type { PermissionRow } from '../data/repos/cashier-permissions';
import type { MemberLogAccessRow } from '../data/repos/op-log';

const noop = () => undefined;

const demoPermissions: PermissionRow[] = [
  { action: 'sale_open', allowed: true },
  { action: 'collect_debt', allowed: true },
  { action: 'add_customer', allowed: false },
  { action: 'daily_prices', allowed: false },
  { action: 'manage_products', allowed: false },
  { action: 'manage_expenses', allowed: true },
  { action: 'set_credit_limit', allowed: true },
];

const demoMembers: MemberLogAccessRow[] = [
  { id: 'm1', displayName: 'محمود', canViewAllLogs: true },
  { id: 'm2', displayName: 'سيد', canViewAllLogs: false },
];

export function PermissionsDemo() {
  return (
    <PermissionsView
      rows={demoPermissions}
      members={demoMembers}
      busy={null}
      error={null}
      onToggle={noop}
      onToggleLogAccess={noop}
    />
  );
}
