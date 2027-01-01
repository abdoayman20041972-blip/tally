/**
 * ملخص المورد في أول كشف الحساب (تبسيط 1 يناير 2027).
 *
 * قبل كده كان: أربع أزرار على سطر واحد، ومفيش رقم غير «المستحق» — فالكاشير ما
 * كانش عارف اتدفع للمورد قد إيه ولا آخر حركة كانت إمتى. دلوقتي: رقم واحد كبير
 * (المستحق)، ومعه صافي المدفوع وآخر حركة، وزرارين للعمل اليومي. «رصيد افتتاحي»
 * و«تعديل الدين» (مالك بس) اتنقلوا جوه «المزيد» عشان الشاشة تبقى أقل أزرار.
 *
 * مفيش حساب هنا: `balance` و`paidNet` و`lastActivity` جايين من صف المورد نفسه.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { balanceState, type SupplierRow } from '../../domain/suppliers';

export interface SupplierSummaryCardProps {
  supplier: SupplierRow;
  canManage: boolean;
  isOwner: boolean;
  onPurchase: () => void;
  onPayment: () => void;
  onOpening: () => void;
  onAdjust: () => void;
}

export function SupplierSummaryCard({
  supplier,
  canManage,
  isOwner,
  onPurchase,
  onPayment,
  onOpening,
  onAdjust,
}: SupplierSummaryCardProps) {
  const [more, setMore] = useState(false);
  const state = balanceState(supplier.balance);

  return (
    <section className="card statement">
      <p className={`statement__hero statement__hero--${state}`}>
        <span className="statement__label">{t('statementBalance')}</span>
        <MoneyText piastres={supplier.balance} strong className="statement__amount" />
      </p>

      <dl className="statement__figures">
        <div>
          <dt>{t('statementPaidNet')}</dt>
          <dd>
            <MoneyText piastres={supplier.paidNet} />
          </dd>
        </div>
        <div>
          <dt>{t('statementLastMove')}</dt>
          <dd>{supplier.lastActivity ?? t('statementNoMove')}</dd>
        </div>
      </dl>

      {canManage ? (
        <div className="statement__actions">
          <Button onClick={onPurchase}>{t('statementAddPurchase')}</Button>
          <Button variant="secondary" onClick={onPayment}>
            {t('statementAddPayment')}
          </Button>
          {isOwner ? (
            <button
              type="button"
              className="statement__more"
              aria-label={t('statementSupplierOptions')}
              aria-haspopup="dialog"
              onClick={() => setMore(true)}
            >
              <span aria-hidden="true">⋮</span>
            </button>
          ) : null}
        </div>
      ) : null}

      <Sheet open={more} title={t('statementSupplierOptions')} onClose={() => setMore(false)}>
        <section className="actions-sheet__section">
          <Button
            variant="ghost"
            className="actions-sheet__item"
            onClick={() => {
              setMore(false);
              onOpening();
            }}
          >
            {t('statementOpeningBalance')}
          </Button>
          <Button
            variant="ghost"
            className="actions-sheet__item"
            onClick={() => {
              setMore(false);
              onAdjust();
            }}
          >
            {t('statementAdjustDebt')}
          </Button>
        </section>
      </Sheet>
    </section>
  );
}
