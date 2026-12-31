/**
 * معرض شاشة العملاء (زي `/ui`): بيرسم نفس مكوّن العرض ببيانات ثابتة ومن غير
 * جلسة، عشان الإثبات البصري على 390px و1280px في الثيمين — بما فيه الفرق بين
 * شاشة المالك (بيعدّل حد الدين) وشاشة الكاشير (بيشوفه بس).
 */
import { useState } from 'react';
import { t } from '../../i18n/ar';
import { Chip } from '../../ui/Chip';
import type { CustomerRow } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';
import { CustomersView } from './CustomersView';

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

export function CustomersPreviewPage() {
  const [owner, setOwner] = useState(true);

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
        openingDoneIds={['c1', 'c3']}
        openingPendingIds={['c2']}
        openingCancelIds={['c3']}
        openingCancelPendingIds={[]}
        query=""
        sort="owed"
        status="ready"
        canAdd
        canEdit={owner}
        canSetLimit={owner}
        busyId={null}
        onQueryChange={() => undefined}
        onSortChange={() => undefined}
        onAdd={() => undefined}
        onHistory={() => undefined}
        onForgive={null}
        canDelete={owner}
        deletableIds={owner ? ['c2', 'c4'] : []}
        onDelete={() => undefined}
        onRetry={() => undefined}
        onEdit={() => undefined}
        onToggle={() => undefined}
        onCreditLimit={() => undefined}
        onOpeningBalance={() => undefined}
        onCancelOpeningBalance={() => undefined}
        canCollect
        canVoidCollection
        onCollect={() => undefined}
        canAdjust
        onAdjust={() => undefined}
      />
    </div>
  );
}
