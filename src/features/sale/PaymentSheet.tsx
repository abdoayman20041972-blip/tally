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
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parseMoneyInput, moneyInputText } from '../../domain/amount-input';
import { CASH_SHORTCUTS, change, overLimit, paymentSplit } from '../../domain/payment';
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
  /** إضافة عميل من نفس الورقة (طلب المستخدم، 1 يناير 2027): الاسم بس إجباري. */
  onCreateCustomer?: (input: { name: string; phone: string | null }) => Promise<string | null>;
}

export function PaymentSheet({
  open,
  total,
  sale,
  customers,
  onClose,
  onConfirm,
  onCreateCustomer,
}: PaymentSheetProps) {
  const [mode, setMode] = useState<PayMode>('cash');
  const [paidText, setPaidText] = useState('');
  const [tenderedText, setTenderedText] = useState('');
  const [customerId, setCustomerId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // إضافة عميل سريع من الورقة نفسها: الاسم بس إجباري، والتليفون اختياري.
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('cash');
    setPaidText(moneyInputText(total));
    // «المضبوط» هو الافتراضي: الكاشير بيبدأ بالمبلغ بالظبط وبيغيّره لو العميل
    // مدّ ورقة أكبر (بند 8).
    setTenderedText(moneyInputText(total));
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
  // الفكة للعرض بس: اللي بيتحاسب هو المبلغ بالظبط، والمدفوع في الحمولة هو
  // `split.paid` مش الورقة اللي في إيد العميل (بند 8).
  const tendered = parseMoneyInput(tenderedText);
  // الفكة على المدفوع مش على الإجمالي: في الدفع الجزئي الباقي آجل، فلو
  // حسبناها على الإجمالي الكاشير بيرجّع للعميل فلوس مش دخلت الدرج
  // (مراجعة ميوز جولة 11).
  const changeDue = tendered.ok ? change(tendered.piastres, split?.paid ?? total) : 0;
  const over =
    customer && split ? overLimit(customer.balance, split.onCredit, customer.creditLimit) : false;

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

      {mode !== 'credit' ? (
        <div className="pay__cash">
          <Field
            label={t('payCash')}
            numeric
            value={tenderedText}
            onChange={setTenderedText}
            inputMode="decimal"
          />
          <div className="pay__modes" role="group">
            <button type="button" onClick={() => setTenderedText(moneyInputText(total))}>
              {t('payExact')}
            </button>
            {CASH_SHORTCUTS.filter((value) => value >= total).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setTenderedText(moneyInputText(value))}
              >
                {moneyInputText(value)}
              </button>
            ))}
          </div>
          {changeDue > 0 ? (
            <p className="pay__change">
              {t('payChange')}: <MoneyText piastres={changeDue} />
            </p>
          ) : null}
        </div>
      ) : null}

      {mode === 'partial' ? (
        <Field
          label={t('payPaid')}
          numeric
          value={paidText}
          onChange={setPaidText}
          inputMode="decimal"
        />
      ) : null}

      <Select
        label={t('payCustomer')}
        value={customerId || null}
        placeholder={t('saleNoCustomer')}
        options={customers.map((row) => ({ value: row.id, label: row.name }))}
        onChange={setCustomerId}
      />

      {onCreateCustomer ? (
        adding ? (
          <div className="pay__new-customer">
            <Field label={t('customerName')} value={newName} onChange={setNewName} />
            <Field
              label={t('customerPhoneLabel')}
              value={newPhone}
              onChange={setNewPhone}
              inputMode="tel"
            />
            <div className="row">
              <Button
                loading={creating}
                disabled={!newName.trim()}
                onClick={() => {
                  setCreating(true);
                  void onCreateCustomer({
                    name: newName.trim(),
                    phone: newPhone.trim() || null,
                  }).then((id) => {
                    setCreating(false);
                    if (!id) return;
                    setCustomerId(id);
                    setAdding(false);
                    setNewName('');
                    setNewPhone('');
                  });
                }}
              >
                {t('customerSave')}
              </Button>
              <Button variant="secondary" onClick={() => setAdding(false)}>
                {t('logsClearCancel')}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            {t('payAddCustomer')}
          </Button>
        )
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
