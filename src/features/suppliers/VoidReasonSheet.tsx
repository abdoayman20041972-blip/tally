/**
 * ورقة سبب الإلغاء (قرار المالك، جولة موس 4).
 *
 * إلغاء على مسار الفلوس من غير سبب هو الحاجة الوحيدة اللي المحل ما يقدرش يعيد
 * بناءها بعدين. الورقة بتفضل إيماءة واحدة: أربع اختيارات بضغطة، أو نص حر.
 * السبب إجباري في السيرفر (`reason_required`) كمان، مش في الشاشة بس.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';

export interface VoidReasonSheetProps {
  open: boolean;
  busy: boolean;
  title: string;
  body: string;
  /** أزرار الحسم: زر واحد للدفعة، وزرّين للشراء (رجوع نقدي/رصيد). */
  actions: { label: string; settle?: 'refund' | 'credit'; variant?: 'primary' | 'danger' }[];
  /** حقل المبلغ الراجع نقدًا — بيظهر مع زر الرجوع بس. */
  refundAmount?: boolean;
  onClose: () => void;
  onConfirm: (reason: string, settle?: 'refund' | 'credit', refundAmount?: number) => void;
}

export function VoidReasonSheet({
  open,
  busy,
  title,
  body,
  actions,
  refundAmount = false,
  onClose,
  onConfirm,
}: VoidReasonSheetProps) {
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason('');
    setRefund('');
    setProblem(null);
  }, [open]);

  const choices = [
    t('voidReasonTypo'),
    t('voidReasonReturned'),
    t('voidReasonNotDelivered'),
    t('voidReasonOther'),
  ];

  function submit(settle?: 'refund' | 'credit') {
    const value = reason.trim();
    if (value === '') {
      setProblem(t('rejectReasonRequired'));
      return;
    }
    let explicit: number | undefined;
    if (settle === 'refund' && refundAmount && refund.trim() !== '') {
      const piastres = Math.round(Number(refund.replace(/,/g, '')) * 100);
      if (!Number.isFinite(piastres) || piastres <= 0) {
        setProblem(t('rejectBadAmount'));
        return;
      }
      explicit = piastres;
    }
    setProblem(null);
    onConfirm(value, settle, explicit);
  }

  return (
    <Sheet
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <div className="row">
          {actions.map((action) => (
            <Button
              key={action.label}
              variant={action.variant ?? 'primary'}
              loading={busy}
              onClick={() => submit(action.settle)}
            >
              {action.label}
            </Button>
          ))}
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{body}</p>
      <div className="row">
        {choices.map((choice) => (
          <Button
            key={choice}
            variant={reason === choice ? 'primary' : 'ghost'}
            onClick={() => setReason(choice)}
          >
            {choice}
          </Button>
        ))}
      </div>
      <Field label={t('voidReasonLabel')} value={reason} onChange={setReason} maxLength={500} />
      {refundAmount && actions.some((action) => action.settle === 'refund') ? (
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
