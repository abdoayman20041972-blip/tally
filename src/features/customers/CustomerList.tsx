/**
 * صفوف قايمة العملاء (بند 8) بعد تبسيط 1 يناير 2027: كل عميل كارت فيه اسمه
 * ورصيده ووسم واحد وفعل أساسي واحد، وباقي الأفعال في ورقة «كل الأفعال»
 * (`CustomerActionsSheet`) — مفيش فعل اتشال، الصف بس بقى أهدى.
 *
 * الفعل الأساسي حسب الحالة: اللي عليه دين الفعل بتاعه السداد (لو معاه صلاحية
 * التحصيل)، وغير كده كشف الحساب. والوسم واحد بالترتيب: بانتظار موافقة المالك،
 * فتجاوز الحد، فمتوقف، فمدين بلا حد.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { balanceSide, customerTag, type CustomerRow } from '../../domain/customers';
import { balanceSideText, customerTagText } from './customer-text';
import type { PendingCustomer } from '../../data/repos/customers';

export interface CustomerListProps {
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  /** سداد دين (المرحلة 3): صلاحية collect_debt. */
  canCollect: boolean;
  /** إلغاء تحصيل: بيفتح نفس الورقة، فمن معاه الإلغاء بس لازم يوصلها (ع-21). */
  canVoidCollection: boolean;
  onCollect: (row: CustomerRow) => void;
  /** كشف العميل وتاريخ قيوده (المرحلة 4، بند 8). */
  onHistory: (row: CustomerRow) => void;
  /** يفتح ورقة كل الأفعال للعميل ده. */
  onMore: (row: CustomerRow) => void;
}

export function CustomerList({
  rows,
  pending,
  lockedIds,
  canCollect,
  canVoidCollection,
  onCollect,
  onHistory,
  onMore,
}: CustomerListProps) {
  return (
    <ul className="customers__list">
      {pending.map((item) => (
        <li className="customer-card" key={item.opId}>
          <div className="customer-card__top">
            <strong className="customer-card__name">{item.name}</strong>
            <span className="tag tag--warning">{t('customersPendingTitle')}</span>
          </div>
          {item.note ? <p className="muted customer-card__note">{item.note}</p> : null}
        </li>
      ))}
      {rows.map((row) => {
        const side = balanceSide(row.balance);
        const tag = customerTag(row, lockedIds.includes(row.id));
        const owes = side === 'owes';
        const canSettle = owes && (canCollect || canVoidCollection);
        return (
          <li className="customer-card" key={row.id}>
            <div className="customer-card__top">
              <strong className="customer-card__name">{row.name}</strong>
              {tag ? (
                <span
                  className={`tag ${tag === 'over' || tag === 'locked' ? 'tag--warning' : 'tag--muted'}`}
                >
                  {customerTagText(tag)}
                </span>
              ) : null}
            </div>
            <p className="customers__balance">
              <span className="muted">{balanceSideText(side)}</span>
              <MoneyText piastres={Math.abs(row.balance)} strong={owes} />
            </p>
            {row.note ? <p className="muted customer-card__note">{row.note}</p> : null}
            <div className="customer-card__actions">
              {canSettle ? (
                <Button onClick={() => onCollect(row)}>{t('collectTitle')}</Button>
              ) : (
                <Button onClick={() => onHistory(row)}>{t('customerHistoryTitle')}</Button>
              )}
              <button
                type="button"
                className="customer-card__more"
                aria-label={t('customerMoreActionsFor', { name: row.name })}
                aria-haspopup="dialog"
                onClick={() => onMore(row)}
              >
                <span aria-hidden="true">⋮</span>
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
