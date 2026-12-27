/**
 * أوراق تعديل الشراء والدفعة (بند 6): التعديل مش إعادة كتابة صف — الشراء
 * بيتحسب فرق على الدفتر، والدفعة بترجع القديمة وتتكتب جديدة (0062).
 *
 * `base_rev` هو اللي الجهاز شافه؛ أي تعديل من جهاز تاني بيرجع `rev_conflict`
 * بدل ما يدوس على تعديل حد تاني.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { PaymentRow, PurchaseRow } from '../../domain/suppliers';

export function PurchaseEditSheet({
  open,
  busy,
  row,
  onClose,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  row: PurchaseRow | null;
  onClose: () => void;
  onSave: (input: {
    total: number;
    settle?: 'refund' | 'credit';
    refundAmount?: number;
    reason: string | null;
  }) => void;
}) {
  const [total, setTotal] = useState('');
  const [settle, setSettle] = useState<'refund' | 'credit'>('credit');
  const [refund, setRefund] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !row) return;
    setTotal(formatMoney(row.total));
    setSettle('credit');
    setRefund('');
    setReason('');
    setProblem(null);
  }, [open, row]);

  // الحقل الفاضي كان بيتقرا صفر، فكانت أزرار التسوية بتظهر قبل ما يكتب حاجة
  // (جولة الفحص الخارجي، منخفض-5).
  const typedTotal = total.trim() === '' ? null : Math.round(Number(total.replace(/,/g, '')) * 100);
  const lower =
    row !== null && typedTotal !== null && Number.isFinite(typedTotal) && typedTotal < row.total;

  function submit() {
    if (!row) return;
    const piastres = Math.round(Number(total.replace(/,/g, '')) * 100);
    if (!Number.isFinite(piastres) || piastres <= 0) {
      setProblem(t('purchaseTotalRequired'));
      return;
    }
    if (reason.trim() === '') {
      setProblem(t('rejectReasonRequired'));
      return;
    }
    setProblem(null);
    // الفلوس بترجع نقدًا بس لو الإجمالي قلّ والمستخدم اختار refund.
    const wantsRefund = piastres < row.total ? settle : null;
    const payload: {
      total: number;
      settle?: 'refund' | 'credit';
      refundAmount?: number;
      reason: string | null;
    } = {
      total: piastres,
      reason: reason.trim() === '' ? null : reason.trim(),
    };
    if (wantsRefund) payload.settle = wantsRefund;
    if (wantsRefund === 'refund' && refund.trim() !== '') {
      const explicit = Math.round(Number(refund.replace(/,/g, '')) * 100);
      if (!Number.isFinite(explicit) || explicit <= 0) {
        setProblem(t('rejectBadAmount'));
        return;
      }
      payload.refundAmount = explicit;
    }
    onSave(payload);
  }

  return (
    <Sheet
      open={open}
      title={t('purchaseEditTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('suppliersSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">
        {t('purchaseTotal')}: {formatMoney(row?.total ?? 0)}
      </p>
      <Field label={t('purchaseTotal')} value={total} onChange={setTotal} numeric />
      <Field label={t('adjustDebtReason')} value={reason} onChange={setReason} maxLength={500} />
      {lower ? (
        <div className="row">
          <Button
            variant={settle === 'credit' ? 'primary' : 'ghost'}
            onClick={() => setSettle('credit')}
          >
            {t('voidPurchaseCredit')}
          </Button>
          <Button
            variant={settle === 'refund' ? 'primary' : 'ghost'}
            onClick={() => setSettle('refund')}
          >
            {t('voidPurchaseRefund')}
          </Button>
        </div>
      ) : null}
      {lower && settle === 'refund' ? (
        <>
          <Field
            label={t('purchaseRefundAmount')}
            value={refund}
            onChange={setRefund}
            numeric
            maxLength={12}
          />
          <p className="muted">{t('purchaseRefundAmountHint')}</p>
        </>
      ) : null}
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}

export function PaymentEditSheet({
  open,
  busy,
  row,
  onClose,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  row: PaymentRow | null;
  onClose: () => void;
  onSave: (input: { amount: number; reason: string | null }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !row) return;
    setAmount(formatMoney(row.amount));
    setReason('');
    setProblem(null);
  }, [open, row]);

  function submit() {
    const piastres = Math.round(Number(amount.replace(/,/g, '')) * 100);
    if (!Number.isFinite(piastres) || piastres <= 0) {
      setProblem(t('paymentAmountRequired'));
      return;
    }
    if (reason.trim() === '') {
      setProblem(t('rejectReasonRequired'));
      return;
    }
    setProblem(null);
    onSave({ amount: piastres, reason: reason.trim() });
  }

  return (
    <Sheet
      open={open}
      title={t('paymentEditTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('suppliersSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{t('paymentEditBody')}</p>
      <Field label={t('paymentAmount')} value={amount} onChange={setAmount} numeric />
      <Field label={t('adjustDebtReason')} value={reason} onChange={setReason} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
