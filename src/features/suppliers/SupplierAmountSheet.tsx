/**
 * ورقة المبلغ والسبب (رصيد افتتاحي / تعديل دين) — مفصولة عن أوراق الشراء
 * والدفع عشان الملف يفضل تحت 300 سطر (قاعدة الريبو).
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { todayLocal } from '../../domain/dates';
import type { SheetProps } from './SupplierSheets';

/** رقم من حقل نصي: الفاصلة الألفية اللي المستخدم بيكتبها أو بيلزقها بتتشال. */
function toNumber(value: string): number {
  return Number(value.replace(/,/g, ''));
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
