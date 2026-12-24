/**
 * صفوف قايمة العملاء (بند 8): الاسم والملاحظة، والرصيد «عليه/له»، وحد الدين
 * بتلات حالاته. الزراير محكومة بالصلاحية: التعديل والإيقاف بـ`add_customer`،
 * وحد الدين للمالك بس (الكاشير بيشوفه في الصف ومش بيغيّره).
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import {
  balanceSide,
  creditLimitState,
  openingCancelState,
  overLimit,
  type CustomerRow,
} from '../../domain/customers';
import { balanceSideText, creditLimitText } from './customer-text';
import type { PendingCustomer } from '../../data/repos/customers';

export interface CustomerListProps {
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  /** فيه صلاحية `add_customer`؟ (الإضافة والتعديل والإيقاف). */
  canManage: boolean;
  /** المالك بس بيشوف زر حد الدين. */
  canSetLimit: boolean;
  busyId: string | null;
  onEdit: (row: CustomerRow) => void;
  onToggle: (row: CustomerRow) => void;
  onCreditLimit: (row: CustomerRow) => void;
  onOpeningBalance: (row: CustomerRow) => void;
  /** إلغاء الرصيد الافتتاحي (مالك بس، وقيد افتتاحي وبس في الدفتر). */
  onCancelOpeningBalance: (row: CustomerRow) => void;
  /** سداد دين (المرحلة 3): صلاحية collect_debt. */
  canCollect: boolean;
  onCollect: (row: CustomerRow) => void;
  /** تصحيح الرصيد الافتتاحي (مالك بس، ولازم قيد افتتاحي موجود). */
  canAdjust: boolean;
  onAdjust: (row: CustomerRow) => void;
  openingDoneIds: string[];
  /** عليهم قيد افتتاحي لسه في الطابور. */
  openingPendingIds: string[];
  /** إلغاء رصيدهم الافتتاحي مسموح دلوقتي. */
  openingCancelIds: string[];
  /** عليهم إلغاء في الطابور لسه. */
  openingCancelPendingIds: string[];
}

export function CustomerList({
  rows,
  pending,
  lockedIds,
  canManage,
  canSetLimit,
  busyId,
  onEdit,
  onToggle,
  onCreditLimit,
  onOpeningBalance,
  onCancelOpeningBalance,
  canCollect,
  onCollect,
  canAdjust,
  onAdjust,
  openingDoneIds,
  openingPendingIds,
  openingCancelIds,
  openingCancelPendingIds,
}: CustomerListProps) {
  return (
    <ul className="list">
      {pending.map((item) => (
        <li className="list__row list__row--wrap" key={item.opId}>
          <div className="list__member">
            <strong>{item.name}</strong>
            {item.note ? <p className="muted">{item.note}</p> : null}
            <span className="customers__tags">
              <span className="tag tag--warning">{t('customersPendingTitle')}</span>
            </span>
            <p className="muted">{t('customersPendingHint')}</p>
          </div>
        </li>
      ))}
      {rows.map((row) => {
        const side = balanceSide(row.balance);
        const locked = lockedIds.includes(row.id);
        const openingDone = openingDoneIds.includes(row.id);
        const openingPending = openingPendingIds.includes(row.id);
        const cancelState = openingCancelState({
          done: openingDone,
          pending: openingCancelPendingIds.includes(row.id),
          cancellable: openingCancelIds.includes(row.id),
        });
        return (
          <li className="list__row list__row--wrap" key={row.id}>
            <div className="list__member">
              <strong>{row.name}</strong>
              {row.note ? <p className="muted">{row.note}</p> : null}
              <p className="customers__balance">
                <span className="muted">{balanceSideText(side)}</span>{' '}
                <MoneyText piastres={Math.abs(row.balance)} strong={side === 'owes'} />
              </p>
              <span className="customers__tags">
                <span className="tag">{creditLimitText(creditLimitState(row.creditLimit))}</span>
                {overLimit(row) ? (
                  <span className="tag tag--warning">{t('customerOverLimit')}</span>
                ) : null}
                {row.active ? null : <span className="tag tag--muted">{t('customerStopped')}</span>}
                {locked ? <span className="tag tag--warning">{t('opPendingApproval')}</span> : null}
              </span>
            </div>
            <div className="row">
              {canManage ? (
                <>
                  <Button
                    variant="secondary"
                    loading={busyId === `edit-${row.id}`}
                    onClick={() => onEdit(row)}
                  >
                    {t('customerEdit')}
                  </Button>
                  <Button
                    variant="ghost"
                    loading={busyId === `toggle-${row.id}`}
                    onClick={() => onToggle(row)}
                  >
                    {row.active ? t('customerStop') : t('customerResume')}
                  </Button>
                </>
              ) : null}
              {canCollect ? (
                <Button variant="secondary" onClick={() => onCollect(row)}>
                  {t('collectTitle')}
                </Button>
              ) : null}
              {canAdjust && openingDone ? (
                <Button variant="ghost" onClick={() => onAdjust(row)}>
                  {t('adjustTitle')}
                </Button>
              ) : null}
              {canSetLimit ? (
                <Button
                  variant="ghost"
                  disabled={locked}
                  loading={busyId === `credit-${row.id}`}
                  onClick={() => onCreditLimit(row)}
                >
                  {t('customersLimitLabel')}
                </Button>
              ) : null}
              {canSetLimit && !openingDone && !openingPending ? (
                <Button variant="ghost" onClick={() => onOpeningBalance(row)}>
                  {t('openingTitle')}
                </Button>
              ) : null}
              {canSetLimit && openingPending ? (
                <span className="muted">{t('openingPendingHint')}</span>
              ) : null}
              {canSetLimit && cancelState === 'ready' ? (
                <Button
                  variant="ghost"
                  loading={busyId === `opening-cancel-${row.id}`}
                  onClick={() => onCancelOpeningBalance(row)}
                >
                  {t('openingCancel')}
                </Button>
              ) : null}
              {canSetLimit && cancelState === 'pending' ? (
                <span className="muted">{t('openingCancelPendingHint')}</span>
              ) : null}
              {canSetLimit && cancelState === 'locked' ? (
                <span className="muted">{t('openingCancelLockedHint')}</span>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
