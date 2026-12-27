/**
 * مسامحة دين العميل (بند 11): مبلغ وسبب، والحد الأقصى هو الدين القائم.
 * القيد بيتكتب على السيرفر، والشاشة بتستنى المزامنة.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/toast-store';
import { t } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { FORGIVE_REASON_MIN } from '../../data/ops/limits';
import { listOpsByKind } from '../../data/repos/pending-ops';
import { submitOp } from '../../data/write-gate';

export interface ForgiveSheetProps {
  customerId: string;
  balance: number;
  deviceCode: string | null;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function ForgiveSheet({
  customerId,
  balance,
  deviceCode,
  open,
  onClose,
  onDone,
}: ForgiveSheetProps) {
  const [amountText, setAmountText] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    const amount = parseMoneyInput(amountText);
    if (!amount.ok) {
      setError(t('forgiveAmount'));
      return;
    }
    if (amount.piastres > balance) {
      setError(t('rejectAmountExceedsBalance'));
      return;
    }
    if (reason.trim().length < FORGIVE_REASON_MIN) {
      setError(t('rejectReasonRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // المسامحة مش محمية بقفل محلي زي التعديل: الرصيد المعروض لقطة من القائمة،
      // ومسامحتين متزامنتين كانتا بيتطبقوا الاتنين لو مجموعهما ≤ الرصيد
      // (مراجعة ميوز، عالي-17). بنحسب المعلّق قبل الإرسال.
      const queued = await listOpsByKind('forgive_customer_debt');
      const pending = queued
        .filter((op) => (op.payload as { customer_id?: string }).customer_id === customerId)
        .reduce((sum, op) => sum + Number((op.payload as { amount?: number }).amount ?? 0), 0);
      if (pending + amount.piastres > balance) {
        setError(t('rejectAmountExceedsBalance'));
        setBusy(false);
        return;
      }
      await submitOp('forgive_customer_debt', {
        customerId,
        amount: amount.piastres,
        reason: reason.trim(),
        deviceCode,
        dependsOn: [],
      });
      showToast(t('forgiveDone'), { tone: 'success' });
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'unknown');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      title={t('forgiveTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button onClick={() => void confirm()} loading={busy}>
            {t('forgiveConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('forgiveCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{t('forgiveIntro')}</p>
      <p>
        {t('forgiveBalance')}: <MoneyText piastres={balance} />
      </p>
      <Field label={t('forgiveAmount')} value={amountText} numeric onChange={setAmountText} />
      <Field label={t('forgiveReason')} value={reason} onChange={setReason} />
      {error ? <p className="field__error">{error}</p> : null}
    </Sheet>
  );
}
