/**
 * ملخص اليوم للكاشير (المرحلة 3، بند 11).
 *
 * الصيغ في `domain/report.ts` (مختبرة لوحدها)، والقراءة من القاعدة المحلية:
 * الفواتير والدفعات والقيود بتاعة اليوم التجاري بتوقيت القاهرة. المفتوحة
 * والملغاة بره الأرقام، وشارة «الأرقام مؤقتة» بتظهر لو فيه عملية لسه ما اترفعتش.
 */
import { useCallback, useEffect, useState } from 'react';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { currentShopId } from '../../data/repos/op-log';
import { listLedgerForDay } from '../../data/repos/customer-ledger';
import { listPaymentsForDay, listSalesForDay } from '../../data/repos/sales';
import { pendingOpCountOrMissing } from '../../data/repos/pending-ops';
import { businessDate, daySummary, type DaySummary } from '../../domain/report';

const EMPTY: DaySummary = {
  salesTotal: 0,
  salesCount: 0,
  cashTotal: 0,
  creditTotal: 0,
  cashReturns: 0,
  collections: 0,
  openCount: 0,
  voidCount: 0,
};

export function CashierDaySummary() {
  const [summary, setSummary] = useState<DaySummary>(EMPTY);
  const [pending, setPending] = useState(0);
  const [date, setDate] = useState('');

  const load = useCallback(async () => {
    const shopId = await currentShopId();
    if (!shopId) return;
    const today = businessDate(new Date());
    setDate(today);
    const [sales, payments, ledger] = await Promise.all([
      listSalesForDay(shopId, today),
      listPaymentsForDay(shopId, today),
      listLedgerForDay(shopId, today),
    ]);
    setSummary(
      daySummary({
        date: today,
        sales: sales.map((sale) => ({
          id: sale.id,
          status: sale.status,
          businessDate: sale.business_date,
          total: sale.total,
          onCredit: sale.on_credit,
        })),
        payments: payments.map((row) => ({
          amount: row.amount,
          businessDate: row.business_date,
        })),
        ledger: ledger.map((row) => ({
          amount: row.amount,
          reason: row.reason,
          businessDate: row.business_date,
        })),
      }),
    );
    setPending(await pendingOpCountOrMissing());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="day" aria-label={t('dayTitle')}>
      <header className="day__head">
        <h2 className="day__title">{t('dayTitle')}</h2>
        <span className="day__date">
          <bdi dir="ltr">{date}</bdi>
        </span>
      </header>
      {pending > 0 ? (
        <p className="day__provisional">{t('dayProvisional', { count: pending })}</p>
      ) : null}
      <dl className="day__grid">
        <div>
          <dt>{t('daySales')}</dt>
          <dd>
            <MoneyText piastres={summary.salesTotal} strong />
          </dd>
        </div>
        <div>
          <dt>{t('dayCount')}</dt>
          <dd>
            <bdi dir="ltr">{summary.salesCount}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t('dayCash')}</dt>
          <dd>
            <MoneyText piastres={summary.cashTotal} />
          </dd>
        </div>
        <div>
          <dt>{t('dayCredit')}</dt>
          <dd>
            <MoneyText piastres={summary.creditTotal} />
          </dd>
        </div>
        <div>
          <dt>{t('dayReturns')}</dt>
          <dd>
            <MoneyText piastres={summary.cashReturns} />
          </dd>
        </div>
        <div>
          <dt>{t('dayCollections')}</dt>
          <dd>
            <MoneyText piastres={summary.collections} />
          </dd>
        </div>
      </dl>
      <p className="day__extra">
        {t('dayOpenLine', { open: summary.openCount, void: summary.voidCount })}
      </p>
    </section>
  );
}
