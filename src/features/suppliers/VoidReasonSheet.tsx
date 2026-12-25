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
  onClose: () => void;
  onConfirm: (reason: string, settle?: 'refund' | 'credit') => void;
}

export function VoidReasonSheet({
  open,
  busy,
  title,
  body,
  actions,
  onClose,
  onConfirm,
}: VoidReasonSheetProps) {
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setReason('');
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
    setProblem(null);
    onConfirm(value, settle);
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
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
