/** حوار إلغاء التحصيل (بند 6): الإلغاء من القيد نفسه في كشف العميل. */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { submitOp } from '../../data/write-gate';

export interface VoidCollectionDialogProps {
  entryId: string;
  amount: number;
  deviceCode: string | null;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function VoidCollectionDialog({
  entryId,
  amount,
  deviceCode,
  open,
  onClose,
  onDone,
}: VoidCollectionDialogProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await submitOp('void_collection', {
        entryId,
        deviceCode,
        reason: reason.trim() === '' ? null : reason.trim(),
        dependsOn: [],
      });
      onDone();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'unknown');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      title={t('voidCollectionTitle')}
      onClose={onClose}
      actions={
        <>
          <Button variant="danger" onClick={() => void confirm()} loading={busy}>
            {t('voidCollectionConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('voidCancel')}
          </Button>
        </>
      }
    >
      <p className="muted">{t('voidCollectionIntro')}</p>
      <p>
        {/* (م-19) مبلغ التحصيل بيتعرض موجب: القيد نفسه سالب في الدفتر. */}
        {t('voidCollectionAmount')}: <MoneyText piastres={Math.abs(amount)} />
      </p>
      <Field label={t('voidCollectionReason')} value={reason} onChange={setReason} />
      {error ? <p className="field__error">{error}</p> : null}
    </Dialog>
  );
}
