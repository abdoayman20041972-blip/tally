/**
 * الإيصال بعد الإتمام (المرحلة 3، بند 8): بيتعرض بعد ما الفاتورة تقفل، وبيفضل
 * على الشاشة لحد ما الكاشير يقفله — العميل بيسأل «الفاتورة بكام؟» بعد الدفع،
 * والفاتورة المفتوحة بقت مقفولة ومش موجودة في التبويبات.
 *
 * البيانات بتتاخد من حالة الشاشة وقت الإتمام، مش من قراءة تانية: الفاتورة بتخرج
 * من قايمة المفتوح بعد الإتمام، فالقراءة بعدها مش مضمونة.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parseReceiptNo } from '../../domain/receipt';
import { receiptDateLabel, receiptDayNumber } from '../../domain/receipt-display';
import { formatMoney } from '../../domain/money';
import { formatQtyUnit } from '../../domain/sale';
import type { SaleLineRow } from '../../data/repos/sales';

export interface ReceiptData {
  receiptNo: string;
  at: Date;
  lines: SaleLineRow[];
  total: number;
  paid: number;
  customerName: string | null;
}

export interface SaleReceiptProps {
  receipt: ReceiptData | null;
  onClose: () => void;
  onNewSale: () => void;
}

function clock(at: Date): string {
  const hours = String(at.getHours()).padStart(2, '0');
  const minutes = String(at.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function SaleReceipt({ receipt, onClose, onNewSale }: SaleReceiptProps) {
  // الرقم المخزّن `P56-270101-0001` بيتفكّ لتاريخ الفتح والتسلسل — مفيش تغيير في البيانات.
  const receiptNo = receipt ? parseReceiptNo(receipt.receiptNo) : null;
  if (!receipt) return null;
  const due = receipt.total - receipt.paid;
  return (
    <Sheet
      open
      title={t('saleReceiptTitle')}
      onClose={onClose}
      footer={
        <div className="pick__footer">
          <Button variant="secondary" onClick={onClose}>
            {t('saleReceiptDone')}
          </Button>
          <Button onClick={onNewSale}>{t('saleReceiptNew')}</Button>
        </div>
      }
    >
      <div className="receipt__head">
        <span className="receipt__no">
          {receiptNo
            ? t('saleInvoiceNo', { no: receiptDayNumber(null, receipt.receiptNo) })
            : receipt.receiptNo}
        </span>
        <span className="receipt__date">{receiptDateLabel(receiptNo?.openedDate ?? null)}</span>
        <span className="receipt__ref">
          <bdi dir="ltr">{receipt.receiptNo}</bdi>
        </span>
        <span className="receipt__meta">
          <bdi dir="ltr">{clock(receipt.at)}</bdi>
          {receipt.customerName ? ` — ${receipt.customerName}` : ` — ${t('saleNoCustomer')}`}
        </span>
      </div>

      <ul className="receipt__lines">
        {receipt.lines.map((line) => (
          <li key={line.id} className="receipt__line">
            <span>{line.name_snapshot}</span>
            <span className="receipt__line-qty">
              <bdi dir="ltr">
                {formatQtyUnit(line.unit, line.qty)} × {formatMoney(line.price_snapshot)}
              </bdi>
            </span>
            <MoneyText piastres={line.line_total} />
          </li>
        ))}
      </ul>

      <div className="receipt__totals">
        <div className="receipt__row">
          <span>{t('saleTotal')}</span>
          <MoneyText piastres={receipt.total} strong />
        </div>
        <div className="receipt__row">
          <span>{t('saleReceiptPaid')}</span>
          <MoneyText piastres={receipt.paid} />
        </div>
        {due > 0 ? (
          <div className="receipt__row receipt__row--due">
            <span>{t('saleReceiptDue')}</span>
            <MoneyText piastres={due} />
          </div>
        ) : null}
      </div>

      <p className="receipt__hint">{t('saleReceiptHint')}</p>
    </Sheet>
  );
}
