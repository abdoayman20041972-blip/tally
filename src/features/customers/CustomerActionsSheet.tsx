/**
 * ورقة أفعال العميل (تبسيط شاشة العملاء، 1 يناير 2027): كل أفعال الصف القديم
 * مجمّعة في أقسام — كشف الحساب، بيانات العميل، الرصيد، والحذف — عشان الصف
 * يبقى اسم ورصيد ووسم وفعل واحد بس.
 *
 * مفيش فعل اتشال ومفيش صلاحية اتغيرت: كل زرار هنا بينادي نفس معالج الصفحة
 * اللي كان في الصف، والسيرفر بيفرض نفس القيود (0034 و0092 وغيرها).
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import {
  balanceSide,
  creditLimitState,
  type CustomerRow,
  type OpeningCancelState,
} from '../../domain/customers';
import { balanceSideText, creditLimitText } from './customer-text';

export interface CustomerActionsSheetProps {
  /** العميل المفتوح، أو null والورقة مقفولة. */
  row: CustomerRow | null;
  /** فيه محاولة على العميل نفسه بانتظار موافقة المالك (حد الدين مقفول). */
  locked: boolean;
  openingDone: boolean;
  openingPending: boolean;
  cancelState: OpeningCancelState;
  /** العملاء اللي ينفع يتحذفوا — من نفس شرط السيرفر (0092). */
  deletable: boolean;
  canEdit: boolean;
  canSetLimit: boolean;
  canCollect: boolean;
  canVoidCollection: boolean;
  canAdjust: boolean;
  canDelete: boolean;
  busyId: string | null;
  onClose: () => void;
  onEdit: (row: CustomerRow) => void;
  onToggle: (row: CustomerRow) => void;
  onCreditLimit: (row: CustomerRow) => void;
  onOpeningBalance: (row: CustomerRow) => void;
  onCancelOpeningBalance: (row: CustomerRow) => void;
  onCollect: (row: CustomerRow) => void;
  onAdjust: (row: CustomerRow) => void;
  onHistory: (row: CustomerRow) => void;
  onForgive: ((row: CustomerRow) => void) | null;
  onDelete: (row: CustomerRow) => void;
}

export function CustomerActionsSheet(props: CustomerActionsSheetProps) {
  const { row } = props;
  if (!row) return null;

  const side = balanceSide(row.balance);
  const limit = creditLimitText(creditLimitState(row.creditLimit));
  // كل فعل بيقفل الورقة الأول، وبعدين يفتح ورقته: الورقتين ما يفتحوش فوق بعض.
  const run = (action: (target: CustomerRow) => void) => () => {
    props.onClose();
    action(row);
  };

  return (
    <Sheet open title={row.name} onClose={props.onClose}>
      <p className="actions-sheet__summary">
        <span>{balanceSideText(side)}</span>
        <MoneyText piastres={Math.abs(row.balance)} strong={side === 'owes'} />
        <span aria-hidden="true">·</span>
        <span>{limit}</span>
      </p>

      <section className="actions-sheet__section">
        <h3 className="actions-sheet__title">{t('customerActionsStatement')}</h3>
        <Button variant="ghost" className="actions-sheet__item" onClick={run(props.onHistory)}>
          {t('customerActionsHistory')}
        </Button>
      </section>

      {props.canEdit ? (
        <section className="actions-sheet__section">
          <h3 className="actions-sheet__title">{t('customerActionsData')}</h3>
          <Button variant="ghost" className="actions-sheet__item" onClick={run(props.onEdit)}>
            {t('customerActionsEditNameNote')}
          </Button>
        </section>
      ) : null}

      <section className="actions-sheet__section">
        <h3 className="actions-sheet__title">{t('customerActionsBalance')}</h3>

        {props.canSetLimit ? (
          <Button
            variant="ghost"
            className="actions-sheet__item"
            disabled={props.locked}
            onClick={run(props.onCreditLimit)}
          >
            {t('customerActionsLimit')}
            <span className="actions-sheet__value">{limit}</span>
          </Button>
        ) : null}

        {props.canSetLimit && !props.openingDone && !props.openingPending ? (
          <Button
            variant="ghost"
            className="actions-sheet__item"
            onClick={run(props.onOpeningBalance)}
          >
            {t('customerActionsOpening')}
          </Button>
        ) : null}
        {props.canSetLimit && props.openingPending ? (
          <p className="muted actions-sheet__hint">{t('openingPendingHint')}</p>
        ) : null}

        {props.canAdjust && props.openingDone ? (
          <Button variant="ghost" className="actions-sheet__item" onClick={run(props.onAdjust)}>
            {t('adjustTitle')}
          </Button>
        ) : null}

        {props.canSetLimit && props.cancelState === 'ready' ? (
          <Button
            variant="ghost"
            className="actions-sheet__item"
            loading={props.busyId === `opening-cancel-${row.id}`}
            onClick={run(props.onCancelOpeningBalance)}
          >
            {t('openingCancel')}
          </Button>
        ) : null}
        {props.cancelState === 'pending' ? (
          <p className="muted actions-sheet__hint">{t('openingCancelPendingHint')}</p>
        ) : null}
        {props.cancelState === 'locked' ? (
          <p className="muted actions-sheet__hint">{t('openingCancelLockedHint')}</p>
        ) : null}

        {props.onForgive && row.balance > 0 ? (
          <Button variant="ghost" className="actions-sheet__item" onClick={run(props.onForgive)}>
            {t('forgiveTitle')}
          </Button>
        ) : null}

        {props.canCollect || props.canVoidCollection ? (
          <Button variant="ghost" className="actions-sheet__item" onClick={run(props.onCollect)}>
            {t('collectTitle')}
          </Button>
        ) : null}

        {props.canEdit ? (
          <Button
            variant="ghost"
            className="actions-sheet__item"
            loading={props.busyId === `toggle-${row.id}`}
            onClick={run(props.onToggle)}
          >
            {row.active ? t('customerStop') : t('customerResume')}
          </Button>
        ) : null}
      </section>

      {props.canDelete ? (
        <section className="actions-sheet__section">
          <h3 className="actions-sheet__title">{t('customerActionsDelete')}</h3>
          {props.deletable && !props.locked ? (
            <Button
              variant="ghost"
              className="actions-sheet__item actions-sheet__item--danger"
              loading={props.busyId === `delete-${row.id}`}
              onClick={run(props.onDelete)}
            >
              {t('customerDelete')}
            </Button>
          ) : (
            <p className="muted actions-sheet__hint">{t('customerDeleteLockedHint')}</p>
          )}
        </section>
      ) : null}
    </Sheet>
  );
}
