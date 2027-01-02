/**
 * المعرض: قايمة الحسابات (`CashiersList` الحقيقية) — مالك وكاشير.
 *
 * كانت الشاشة دي مش موجودة في المعرض، فمفيش لقطة ولا فحص وصول بيشوفها.
 * الأعضاء وهميون والحالة ثابتة: مفيش نداء شبكة ولا جلسة.
 */
import { CashiersList } from '../features/owner/CashiersList';
import type { ManagedMember } from '../app/manage-accounts';

const demoMembers: ManagedMember[] = [
  {
    id: 'member-1',
    user_id: 'user-1',
    display_name: 'محمد',
    role: 'cashier',
    status: 'active',
    email: 'abdoayman1972@gmail.com',
  },
  {
    id: 'member-2',
    user_id: 'user-2',
    display_name: 'Abdo',
    role: 'owner',
    status: 'active',
    email: 'abdoayman20041972@gmail.com',
  },
];

function noop(): void {
  // المعرض مش بينفّذ إجراءات.
}

export function CashiersDemo() {
  return (
    <div className="page">
      <CashiersList
        members={demoMembers}
        busy={null}
        onRemove={noop}
        onChangePassword={noop}
        onResetPin={noop}
        onToggle={noop}
      />
    </div>
  );
}
