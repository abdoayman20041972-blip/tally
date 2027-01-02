/**
 * عرض الفاتورة (المرحلة 3، بند 9): نفس أرقام الورقة — الأسطر، الإجمالي،
 * المدفوع، الآجل، الملاحظة، ورقم اليوم والجهاز.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { formatQtyUnit } from '../../domain/sale';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';

export interface ReceiptViewProps {
  sale: SaleRow;
  lines: SaleLineRow[];
  onNew?: () => void;
  onTakeOver?: () => void;
  canTakeOver?: boolean;
  customerName?: string | null;
}

export function ReceiptView({
  sale,
  lines,
  onNew,
  onTakeOver,
  canTakeOver = false,
  customerName = null,
}: ReceiptViewProps) {
  const live = lines.filter((line) => line.removed_at === null);
  return (
    <article className="receipt">
      <header className="receipt__head">
        <h2 className="receipt__title">{t('receiptTitle')}</h2>
        <span className="receipt__number">
          <bdi dir="ltr">{sale.receipt_no}</bdi>
        </span>
      </header>
      <dl className="receipt__meta">
        <div>
          <dt>{t('receiptDaySeq')}</dt>
          <dd>
            <bdi dir="ltr">{sale.day_seq ?? '—'}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t('receiptTime')}</dt>
          <dd>
            <bdi dir="ltr">{sale.opened_at.slice(11, 16)}</bdi>
          </dd>
        </div>
        <div>
          <dt>{t('receiptDevice')}</dt>
          <dd>
            <bdi dir="ltr">{sale.owner_device_code ?? '—'}</bdi>
          </dd>
        </div>
        {customerName ? (
          <div>
            <dt>{t('saleCustomer')}</dt>
            <dd>{customerName}</dd>
          </div>
        ) : null}
      </dl>

      {/* أربع خانات ثابتة (2 يناير 2027): الصنف | الكمية | السعر | الإجمالي،
          عشان الأرقام تقرا تحت بعضها مش ملزوقة في سطر واحد. */}
      <div className="receipt__table">
        <div className="receipt__cols" aria-hidden="true">
          <span>{t('receiptColItem')}</span>
          <span>{t('receiptColQty')}</span>
          <span>{t('receiptColPrice')}</span>
          <span>{t('saleTotal')}</span>
        </div>
        <ul className="receipt__lines">
          {live.map((line) => (
            <li key={line.id}>
              <span className="receipt__line-name">{line.name_snapshot}</span>
              <span className="receipt__line-qty">
                <bdi dir="ltr">{formatQtyUnit(line.unit, line.qty)}</bdi>
              </span>
              <span className="receipt__line-price">
                <bdi dir="ltr">{formatMoney(line.price_snapshot)}</bdi>
              </span>
              <MoneyText piastres={line.line_total} className="receipt__line-total" />
            </li>
          ))}
        </ul>
      </div>

      <div className="receipt__totals">
        <div className="receipt__total-row receipt__total-row--sum">
          <span>{t('saleTotal')}</span>
          <MoneyText piastres={sale.total} strong />
        </div>
        <div className="receipt__total-row">
          <span>{t('receiptPaid')}</span>
          <MoneyText piastres={sale.paid_cash} />
        </div>
        <div className="receipt__total-row">
          <span>{t('receiptCredit')}</span>
          <MoneyText piastres={sale.on_credit} />
        </div>
      </div>

      {sale.note ? (
        <p className="receipt__note">
          <span>{t('receiptNote')}</span> {sale.note}
        </p>
      ) : null}

      <footer className="receipt__actions">
        {canTakeOver ? (
          <Button variant="secondary" onClick={onTakeOver}>
            {t('saleTakeOver')}
          </Button>
        ) : null}
        {onNew ? (
          <Button size="lg" onClick={onNew}>
            {t('receiptNew')}
          </Button>
        ) : null}
      </footer>
    </article>
  );
}
