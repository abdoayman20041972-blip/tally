/**
 * شكل شاشة العملاء (بند 8) كمكوّن عرض بس: البحث والترتيب والقايمة.
 * الشاشة الحقيقية (CustomersPage) هي اللي بتقرا القاعدة وبتكتب من البوابة،
 * فالمعرض/الإثبات البصري بيرسم نفس المكوّن ده ببيانات ثابتة.
 */
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { Select } from '../../ui/Select';
import { t } from '../../i18n/ar';
import type { CustomerRow, SortMode } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';
import { CustomerList } from './CustomerList';

export interface CustomersViewProps {
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  openingDoneIds: string[];
  openingPendingIds: string[];
  openingCancelIds: string[];
  openingCancelPendingIds: string[];
  query: string;
  sort: SortMode;
  status: 'loading' | 'ready' | 'error';
  canAdd: boolean;
  canEdit: boolean;
  canSetLimit: boolean;
  busyId: string | null;
  onQueryChange: (value: string) => void;
  onSortChange: (value: SortMode) => void;
  onAdd: () => void;
  onRetry: () => void;
  onEdit: (row: CustomerRow) => void;
  onToggle: (row: CustomerRow) => void;
  onCreditLimit: (row: CustomerRow) => void;
  onOpeningBalance: (row: CustomerRow) => void;
  onCancelOpeningBalance: (row: CustomerRow) => void;
  /** سداد دين (المرحلة 3): صلاحية collect_debt. */
  canCollect: boolean;
  canVoidCollection: boolean;
  onCollect: (row: CustomerRow) => void;
  /** تصحيح الرصيد الافتتاحي (مالك بس). */
  canAdjust: boolean;
  onAdjust: (row: CustomerRow) => void;
  onHistory: (row: CustomerRow) => void;
  onForgive: ((row: CustomerRow) => void) | null;
  /** حذف عميل بلا حركة (0092): مالك بس. */
  canDelete: boolean;
  deletableIds: string[];
  onDelete: (row: CustomerRow) => void;
}

export function CustomersView(props: CustomersViewProps) {
  const { status, rows, pending, query, canAdd, canEdit, canSetLimit } = props;

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('customersTitle')}</h1>
        <p className="muted">{t('customersIntro')}</p>
        <div className="customers__tools">
          <Field
            label={t('customersSearch')}
            placeholder={t('customersSearchPlaceholder')}
            value={query}
            onChange={props.onQueryChange}
            type="search"
          />
          <Select
            label={t('customersSort')}
            value={props.sort}
            options={[
              { value: 'owed', label: t('customersSortOwed') },
              { value: 'name', label: t('customersSortName') },
            ]}
            onChange={(value) => props.onSortChange(value === 'name' ? 'name' : 'owed')}
          />
        </div>
        <div className="row">
          {canAdd ? <Button onClick={props.onAdd}>{t('customersAdd')}</Button> : null}
        </div>
        {canEdit ? null : <p className="muted">{t('customersCashierEditHint')}</p>}
        {canSetLimit ? null : <p className="muted">{t('customersCashierLimitHint')}</p>}
      </section>

      {status === 'loading' ? <Loading rows={3} /> : null}
      {status === 'error' ? (
        <ErrorState title={t('customersLoadFailed')} onRetry={props.onRetry} />
      ) : null}
      {status === 'ready' && rows.length === 0 && pending.length === 0 ? (
        <section className="card">
          {query ? (
            <EmptyState title={t('customersNoMatch')} />
          ) : (
            <EmptyState title={t('customersEmptyTitle')} hint={t('customersEmptyHint')} />
          )}
        </section>
      ) : null}
      {status === 'ready' && rows.length + pending.length > 0 ? (
        <section className="card">
          <CustomerList
            rows={rows}
            pending={pending}
            lockedIds={props.lockedIds}
            openingDoneIds={props.openingDoneIds}
            openingPendingIds={props.openingPendingIds}
            openingCancelIds={props.openingCancelIds}
            openingCancelPendingIds={props.openingCancelPendingIds}
            canEdit={canEdit}
            canSetLimit={canSetLimit}
            busyId={props.busyId}
            onEdit={props.onEdit}
            onToggle={props.onToggle}
            onCreditLimit={props.onCreditLimit}
            onOpeningBalance={props.onOpeningBalance}
            onCancelOpeningBalance={props.onCancelOpeningBalance}
            canCollect={props.canCollect}
            canVoidCollection={props.canVoidCollection}
            onCollect={props.onCollect}
            canAdjust={props.canAdjust}
            onAdjust={props.onAdjust}
            onHistory={props.onHistory}
            onForgive={props.onForgive}
            canDelete={props.canDelete}
            deletableIds={props.deletableIds}
            onDelete={props.onDelete}
          />
        </section>
      ) : null}
    </div>
  );
}
