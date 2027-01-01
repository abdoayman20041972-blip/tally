/**
 * شكل شاشة العملاء (بند 8) كمكوّن عرض بس: العنوان والعدد والإضافة، وبحث واحد
 * وشرائح الترتيب، والقايمة.
 * الشاشة الحقيقية (CustomersPage) هي اللي بتقرا القاعدة وبتكتب من البوابة،
 * فالمعرض/الإثبات البصري بيرسم نفس المكوّن ده ببيانات ثابتة.
 *
 * تبسيط 1 يناير 2027: البحث والترتيب اندمجوا (حقل واحد + شريحتين بدل قائمة
 * منسدلة)، والعدد جنب العنوان. الأفعال نفسها بقت في ورقة لكل عميل.
 */
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import type { CustomerRow, SortMode } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';
import { CustomerList } from './CustomerList';
import { customersCountText } from './customer-text';

export interface CustomersViewProps {
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  /** كل العملاء، مش نتايج البحث — العدد المعروض جنب العنوان. */
  total: number;
  query: string;
  sort: SortMode;
  status: 'loading' | 'ready' | 'error';
  canAdd: boolean;
  /** سداد دين (المرحلة 3): صلاحية collect_debt. */
  canCollect: boolean;
  canVoidCollection: boolean;
  onQueryChange: (value: string) => void;
  onSortChange: (value: SortMode) => void;
  onAdd: () => void;
  onRetry: () => void;
  onCollect: (row: CustomerRow) => void;
  onHistory: (row: CustomerRow) => void;
  /** يفتح ورقة كل الأفعال (تعديل، حد الدين، إيقاف، حذف …). */
  onMore: (row: CustomerRow) => void;
}

export function CustomersView(props: CustomersViewProps) {
  const { status, rows, pending, query, total, sort, canAdd } = props;

  return (
    <div className="page customers">
      <header className="customers__head">
        <h1 className="customers__title">{t('customersTitle')}</h1>
        <span className="customers__count">{customersCountText(total)}</span>
        {canAdd ? <Button onClick={props.onAdd}>{t('customersAdd')}</Button> : null}
      </header>

      <input
        className="customers__search"
        type="search"
        value={query}
        aria-label={t('customersSearch')}
        placeholder={t('customersSearchPlaceholder')}
        onChange={(event) => props.onQueryChange(event.target.value)}
      />

      <div className="customers__sort" role="group" aria-label={t('customersSort')}>
        <Chip active={sort === 'owed'} onClick={() => props.onSortChange('owed')}>
          {t('customersSortOwed')}
        </Chip>
        <Chip active={sort === 'name'} onClick={() => props.onSortChange('name')}>
          {t('customersSortName')}
        </Chip>
      </div>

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
        <CustomerList
          rows={rows}
          pending={pending}
          lockedIds={props.lockedIds}
          canCollect={props.canCollect}
          canVoidCollection={props.canVoidCollection}
          onCollect={props.onCollect}
          onHistory={props.onHistory}
          onMore={props.onMore}
        />
      ) : null}
    </div>
  );
}
