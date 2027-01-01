/**
 * معرض شاشة العملاء (زي `/ui`): بيرسم نفس مكوّن العرض ببيانات ثابتة ومن غير
 * جلسة، عشان الإثبات البصري على 390px و1280px في الثيمين — بما فيه الفرق بين
 * شاشة المالك (بيعدّل حد الدين) وشاشة الكاشير (بيشوفه بس).
 *
 * تبسيط 1 يناير 2027: المعرض بيفتح ورقة كل الأفعال كمان، عشان الفرق بين
 * المالك والكاشير يبان في الورقة اللي بقى فيها الأفعال.
 */
import { useState } from 'react';
import { t } from '../../i18n/ar';
import { Chip } from '../../ui/Chip';
import { openingCancelState, type CustomerRow } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';
import { CustomersView } from './CustomersView';
import { CustomerActionsSheet } from './CustomerActionsSheet';

const FIXTURES: CustomerRow[] = [
  {
    id: 'c1',
    name: 'عم صابر',
    phone: '01001234567',
    note: 'بقالة الشارع',
    creditLimit: 50000,
    active: true,
    balance: 73550,
  },
  {
    id: 'c2',
    name: 'أحمد عبد الله',
    phone: null,
    note: 'جنب الجامع',
    creditLimit: 0,
    active: true,
    balance: 12000,
  },
  {
    id: 'c3',
    name: 'محمود',
    phone: null,
    note: null,
    creditLimit: null,
    active: true,
    balance: 0,
  },
  {
    id: 'c4',
    name: 'حسن الديب',
    phone: null,
    note: 'حساب قديم',
    creditLimit: 100000,
    active: false,
    balance: -4200,
  },
];

const PENDING: PendingCustomer[] = [
  {
    opId: 'op-1',
    name: 'عميل لسه مستني الرفع',
    phone: null,
    note: 'اتضاف أوفلاين',
    performedAt: '',
  },
];

const noop = () => undefined;

export function CustomersPreviewPage() {
  const [owner, setOwner] = useState(true);
  const [actionsRow, setActionsRow] = useState<CustomerRow | null>(FIXTURES[0] ?? null);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('uiGalleryTitle')}</h1>
        <div className="row">
          <Chip active={owner} onClick={() => setOwner(true)}>
            {t('customersPreviewOwner')}
          </Chip>
          <Chip active={!owner} onClick={() => setOwner(false)}>
            {t('customersPreviewCashier')}
          </Chip>
        </div>
      </section>
      <CustomersView
        rows={FIXTURES}
        pending={PENDING}
        lockedIds={['c2']}
        total={FIXTURES.length + PENDING.length}
        query=""
        sort="owed"
        status="ready"
        canAdd
        canCollect
        canVoidCollection
        onQueryChange={noop}
        onSortChange={noop}
        onAdd={noop}
        onRetry={noop}
        onCollect={noop}
        onHistory={noop}
        onMore={(row) => setActionsRow(row)}
      />
      <CustomerActionsSheet
        row={actionsRow}
        locked={actionsRow?.id === 'c2'}
        openingDone={actionsRow?.id === 'c1'}
        openingPending={false}
        cancelState={
          actionsRow?.id === 'c3'
            ? openingCancelState({ done: true, pending: false, cancellable: true })
            : 'none'
        }
        deletable={actionsRow?.id === 'c2' || actionsRow?.id === 'c4'}
        canEdit={owner}
        canSetLimit={owner}
        canCollect
        canVoidCollection
        canAdjust={owner}
        canDelete={owner}
        busyId={null}
        onClose={() => setActionsRow(null)}
        onEdit={noop}
        onToggle={noop}
        onCreditLimit={noop}
        onOpeningBalance={noop}
        onCancelOpeningBalance={noop}
        onCollect={noop}
        onAdjust={noop}
        onHistory={noop}
        onForgive={owner ? noop : null}
        onDelete={noop}
      />
    </div>
  );
}
