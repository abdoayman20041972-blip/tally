/**
 * حوار إلغاء الفاتورة (بند 6): بيعرض بالظبط اللي هيرجع نقدي، واللي هيتشال من
 * الدفتر، وأي رصيد دائن — قبل الإلغاء مش بعده.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { surplusFor, type Settle } from '../../domain/edit';
import { baseSnapshotOf, customerBalance, loadSale } from '../../data/repos/sales';
import { submitOp } from '../../data/write-gate';

export interface VoidSaleDialogProps {
  saleId: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function VoidSaleDialog({ saleId, open, onClose, onDone }: VoidSaleDialogProps) {
  const [paid, setPaid] = useState(0);
  const [credit, setCredit] = useState(0);
  const [balance, setBalance] = useState(0);
  const [reason, setReason] = useState('');
  const [settle] = useState<Settle>('credit');
  const [refundText, setRefundText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      const loaded = await loadSale(saleId);
      if (!alive || !loaded) return;
      const current = await customerBalance(loaded.sale.customer_id);
      if (!alive) return;
      setPaid(Number(loaded.sale.paid_cash));
      setCredit(Number(loaded.sale.on_credit));
      setBalance(current - Number(loaded.sale.on_credit));
      setError(null);
    })();
    return () => {
      alive = false;
    };
  }, [open, saleId]);

  const surplus = surplusFor(balance);
  const refund = parseMoneyInput(refundText);

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const loaded = await loadSale(saleId);
      if (!loaded) throw new Error('missing');
      await submitOp('void_sale', {
        saleId,
        deviceCode: loaded.sale.owner_device_code,
        baseRev: Number(loaded.sale.rev),
        baseSnapshot: baseSnapshotOf(loaded),
        settle,
        refundAmount: refund.ok ? refund.piastres : 0,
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
      title={t('voidTitle')}
      onClose={onClose}
      actions={
        <>
          <Button variant="danger" onClick={() => void confirm()} loading={busy}>
            {t('voidConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('voidCancel')}
          </Button>
        </>
      }
    >
      <p className="muted">{t('voidIntro')}</p>
      <dl className="summary">
        <div className="summary__row">
          <dt>{t('voidCashBack')}</dt>
          <dd>
            <MoneyText piastres={-paid} />
          </dd>
        </div>
        <div className="summary__row">
          <dt>{t('voidLedgerOff')}</dt>
          <dd>
            <MoneyText piastres={-credit} />
          </dd>
        </div>
        {surplus > 0 ? (
          <div className="summary__row">
            <dt>{t('voidSurplus')}</dt>
            <dd>
              <MoneyText piastres={surplus} />
            </dd>
          </div>
        ) : null}
      </dl>
      {surplus > 0 ? (
        <Field
          label={t('editSummaryRefund')}
          value={refundText}
          numeric
          onChange={setRefundText}
        />
      ) : null}
      <Field label={t('voidReason')} value={reason} onChange={setReason} />
      {error ? <p className="field__error">{error}</p> : null}
    </Dialog>
  );
}
