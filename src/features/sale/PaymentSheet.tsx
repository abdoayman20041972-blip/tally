/**
 * ورقة الدفع (المرحلة 3، بند 8): نقدي/آجل/جزئي، فكة، وتنبيه حد الدين.
 *
 * القاعدة: الدفع مش بيعدّي الإجمالي (`payment_exceeds_total`)، والآجل محتاج
 * عميل، والدفع صفر مسموح لو الفاتورة كلها آجل. زر التأكيد بيتقفل لحظيًا بعد
 * أول ضغطة (منع فاتورتين).
 */
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parseMoneyInput, moneyInputText } from '../../domain/amount-input';
import { overLimit, paymentSplit } from '../../domain/payment';
import type { CustomerRow } from '../../domain/customers';
import type { SaleRow } from '../../data/repos/sales';

export type PayMode = 'cash' | 'credit' | 'partial';

export interface PaymentResult {
  paidCash: number;
  customer: CustomerRow | null;
}

export interface PaymentSheetProps {
  open: boolean;
  total: number;
  sale: SaleRow;
  customers: CustomerRow[];
  onClose: () => void;
  onConfirm: (result: PaymentResult) => Promise<void>;
}

export function PaymentSheet({
  open,
  total,
  sale,
  customers,
  onClose,
  onConfirm,
}: PaymentSheetProps) {
  const [mode, setMode] = useState<PayMode>('cash');
  const [paidText, setPaidText] = useState('');
  const [customerId, setCustomerId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode('cash');
    setPaidText(moneyInputText(total));
    setCustomerId(sale.customer_id ?? '');
    setBusy(false);
    setProblem(null);
  }, [open, sale.customer_id, total]);

  const customer = useMemo(
    () => customers.find((row) => row.id === customerId) ?? null,
    [customerId, customers],
  );

  const paid = useMemo(() => {
    if (mode === 'cash') return total;
    if (mode === 'credit') return 0;
    const parsed = parseMoneyInput(paidText);
    return parsed.ok ? parsed.piastres : null;
  }, [mode, paidText, total]);

  const split = paid === null ? null : paymentSplit(total, paid);
  const over = customer && split ? overLimit(customer.balance, split.onCredit, customer.creditLimit) : false;

  const confirm = async () => {
    if (busy) return;
    if (split === null) {
      setProblem(t('saleErrPayment'));
      return;
    }
    if (split.onCredit > 0 && !customer) {
      setProblem(t('payNoCustomer'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await onConfirm({ paidCash: split.paid, customer });
    } catch {
      setProblem(t('saleErrRows'));
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      title={t('payTitle')}
      onClose={onClose}
      footer={
        <div className="pay__footer">
          <Button size="lg" onClick={() => void confirm()} loading={busy} disabled={busy}>
            {busy ? t('payDisabled') : t('payConfirm')}
          </Button>
        </div>
      }
    >
      <div className="pay__total">
        <span>{t('saleTotal')}</span>
        <MoneyText piastres={total} strong />
      </div>

      <div className="pay__modes" role="group">
        <button
          type="button"
          className={mode === 'cash' ? 'is-active' : ''}
          onClick={() => setMode('cash')}
        >
          {t('payCash')}
        </button>
        <button
          type="button"
          className={mode === 'credit' ? 'is-active' : ''}
          onClick={() => setMode('credit')}
        >
          {t('payCredit')}
        </button>
        <button
          type="button"
          className={mode === 'partial' ? 'is-active' : ''}
          onClick={() => setMode('partial')}
        >
          {t('payPartial')}
        </button>
      </div>

      {mode === 'partial' ? (
        <Field
          label={t('payPaid')}
          numeric
          value={paidText}
          onChange={setPaidText}
          inputMode="decimal"
        />
      ) : null}

      {mode !== 'cash' ? (
        <label className="pay__customer">
          <span>{t('payCustomer')}</span>
          <select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
            <option value="">{t('saleNoCustomer')}</option>
            {customers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {split ? (
        <dl className="pay__split">
          <div>
            <dt>{t('payPaid')}</dt>
            <dd>
              <MoneyText piastres={split.paid} />
            </dd>
          </div>
          <div>
            <dt>{t('payRemaining')}</dt>
            <dd>
              <MoneyText piastres={split.onCredit} />
            </dd>
          </div>
        </dl>
      ) : null}

      {over ? <p className="pay__warn">{t('payOverLimit')}</p> : null}
      {split && split.onCredit > 0 && !customer ? (
        <p className="pay__problem">{t('payNoCustomer')}</p>
      ) : null}
      {problem ? (
        <p className="pay__problem" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
