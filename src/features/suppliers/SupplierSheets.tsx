/**
 * أوراق المرحلة 5 على شاشة المورد (بند 6): شراء، دفعة، رصيد افتتاحي، وتعديل دين.
 *
 * كل ورقة بتجمع القيم وبتتحقق منها محليًا بنفس حدود العقد، وبعدها بتنادي دالة
 * المستودع اللي بتبني الحمولة من البوابة. مفيش كتابة مباشرة على أي جدول.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { purchaseTotal } from '../../domain/suppliers';
import { todayLocal } from '../../domain/dates';

/** رقم من حقل نصي: الفاصلة الألفية اللي المستخدم بيكتبها أو بيلزقها بتتشال. */
function toNumber(value: string): number {
  return Number(value.replace(/,/g, ''));
}

export interface SheetProps {
  open: boolean;
  busy: boolean;
  onClose: () => void;
}

/** شراء: رؤوس/وزن صافي/سعر كيلو (بيحسبوا الإجمالي) أو إجمالي يدوي، ومدفوع كاش. */
export function PurchaseSheet({
  open,
  busy,
  supplierId,
  today,
  onClose,
  onSave,
}: SheetProps & {
  supplierId: string;
  today: string;
  onSave: (input: {
    supplierId: string;
    businessDate: string;
    total: number;
    paid: number;
    heads: number;
    netGrams: number;
    pricePerKg: number;
    note: string | null;
  }) => void;
}) {
  const [date, setDate] = useState(today);
  const [heads, setHeads] = useState('');
  const [kilos, setKilos] = useState('');
  const [pricePerKg, setPricePerKg] = useState('');
  const [total, setTotal] = useState('');
  const [paid, setPaid] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDate(today);
    setHeads('');
    setKilos('');
    setPricePerKg('');
    setTotal('');
    setPaid('');
    setNote('');
    setProblem(null);
  }, [open, today]);

  // الوزن بالجرام وسعر الكيلو بالقروش: الإجمالي = وزن × سعر / 1000 (تقريب واحد).
  const grams = Math.round(toNumber(kilos || '0') * 1000);
  const price = Math.round(toNumber(pricePerKg || '0') * 100);
  const computed = purchaseTotal(grams, price);
  // الإجمالي المكتوب (أو المحسوب من الوزن/السعر) — التحذير والتسجيل بيقروا منه.
  const enteredTotal = total.trim() === '' ? computed : Math.round(toNumber(total) * 100);

  function submit() {
    const totalPiastres = enteredTotal;
    if (!Number.isFinite(totalPiastres) || totalPiastres <= 0) {
      setProblem(t('purchaseTotalRequired'));
      return;
    }
    const paidPiastres = paid.trim() === '' ? 0 : Math.round(toNumber(paid) * 100);
    if (!Number.isFinite(paidPiastres) || paidPiastres < 0) {
      setProblem(t('purchaseTotalRequired'));
      return;
    }
    // السيرفر بيرفض `paid > total` (قيد 0008 على `purchases.paid`)، والرفض
    // بعد الحفظ كان مفاجأة. التحذير هنا قبل الإرسال، والزيادة تتسجل كدفعة.
    if (paidPiastres > totalPiastres) {
      setProblem(t('purchasePaidTooBig'));
      return;
    }
    if (!date) {
      setProblem(t('purchaseDateBad'));
      return;
    }
    setProblem(null);
    onSave({
      supplierId,
      businessDate: date,
      total: totalPiastres,
      paid: paidPiastres,
      heads: Math.round(toNumber(heads || '0')),
      netGrams: grams,
      pricePerKg: price,
      note: note.trim() === '' ? null : note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={t('purchaseFormTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('purchaseSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <Field label={t('purchaseDate')} value={date} onChange={setDate} type="date" />
      <Field label={t('purchaseHeads')} value={heads} onChange={setHeads} numeric />
      <Field label={t('purchaseNetGrams')} value={kilos} onChange={setKilos} numeric />
      <Field label={t('purchasePricePerKg')} value={pricePerKg} onChange={setPricePerKg} numeric />
      {paid.trim() !== '' && Math.round(toNumber(paid) * 100) > enteredTotal ? (
        <p className="tag tag--warning" role="alert">
          {t('purchasePaidTooBigHint')}
        </p>
      ) : null}
      <p className="muted">
        {t('purchaseTotal')}: {formatMoney(computed)}
      </p>
      <Field
        label={t('purchaseTotal')}
        value={total}
        onChange={setTotal}
        numeric
        placeholder={formatMoney(computed)}
      />
      <Field label={t('purchasePaid')} value={paid} onChange={setPaid} numeric />
      <Field label={t('purchaseNote')} value={note} onChange={setNote} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}

/** دفعة: المبلغ والتاريخ والملاحظة. الدفعة الأكبر من المستحق مسموحة (بند 6). */
export function PaymentSheet({
  open,
  busy,
  supplierId,
  today,
  onClose,
  onSave,
}: SheetProps & {
  supplierId: string;
  today: string;
  onSave: (input: {
    supplierId: string;
    amount: number;
    businessDate: string;
    note: string | null;
  }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setDate(today);
    setNote('');
    setProblem(null);
  }, [open, today]);

  function submit() {
    const piastres = Math.round(toNumber(amount) * 100);
    if (!Number.isFinite(piastres) || piastres <= 0) {
      setProblem(t('paymentAmountRequired'));
      return;
    }
    setProblem(null);
    onSave({
      supplierId,
      amount: piastres,
      businessDate: date,
      note: note.trim() === '' ? null : note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={t('paymentFormTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('paymentSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <Field label={t('paymentAmount')} value={amount} onChange={setAmount} numeric />
      <Field label={t('paymentDate')} value={date} onChange={setDate} type="date" />
      <Field label={t('paymentNote')} value={note} onChange={setNote} maxLength={500} />
      <p className="muted">{t('paymentOverpayHint')}</p>
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}

/** رصيد افتتاحي أو تعديل دين: مبلغ بإشارة وسبب (السبب إلزامي في التعديل). */
export function AmountReasonSheet({
  open,
  busy,
  title,
  body,
  amountLabel,
  reasonRequired,
  onClose,
  onSave,
}: SheetProps & {
  title: string;
  body: string;
  amountLabel: string;
  reasonRequired: boolean;
  onSave: (input: { amount: number; reason: string | null; date: string }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(todayLocal());
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setReason('');
    // التاريخ كان بيتثبت وقت التركيب: ورقة اتفتحت يوم واتسجلت يوم تاني كانت
    // بتحفظ تاريخ أول فتح (جولة الفحص الخارجي، منخفض-6).
    setDate(todayLocal());
    setProblem(null);
  }, [open]);

  function submit() {
    const piastres = Math.round(toNumber(amount) * 100);
    if (!Number.isFinite(piastres) || piastres === 0) {
      setProblem(t('adjustDebtAmountZero'));
      return;
    }
    if (reasonRequired && reason.trim() === '') {
      setProblem(t('adjustDebtReasonRequired'));
      return;
    }
    setProblem(null);
    onSave({ amount: piastres, reason: reason.trim() === '' ? null : reason.trim(), date });
  }

  return (
    <Sheet
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('adjustDebtSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{body}</p>
      <Field label={amountLabel} value={amount} onChange={setAmount} numeric />
      <Field label={t('purchaseDate')} value={date} onChange={setDate} type="date" />
      <Field label={t('adjustDebtReason')} value={reason} onChange={setReason} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}

/** قايمة اختيار المورد (بتستعملها أوراق الشراء والدفع لو المحل عنده أكتر من مورد). */
export function SupplierSelect(props: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return <Select {...props} />;
}
