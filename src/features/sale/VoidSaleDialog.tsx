/**
 * حوار إلغاء الفاتورة (بند 6): بيعرض بالظبط اللي هيرجع نقدي، واللي هيتشال من
 * الدفتر، وأي رصيد دائن — قبل الإلغاء مش بعده.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { rejectionText } from '../../ui/rejection-text';
import { surplusFor, type Settle } from '../../domain/edit';
import { settleWire } from '../../domain/settle';
import { readDeviceCode } from '../../data/repos/device';
import {
  baseSnapshotOf,
  customerBalance,
  loadSale,
  pendingOpsForSale,
} from '../../data/repos/sales';
import { submitOp } from '../../data/write-gate';

export interface VoidSaleDialogProps {
  saleId: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  /** رد الفائض نقدي للمالك بس (0076، ع-4). */
  canRefund: boolean;
}

export function VoidSaleDialog({ saleId, open, onClose, onDone, canRefund }: VoidSaleDialogProps) {
  const [paid, setPaid] = useState(0);
  const [credit, setCredit] = useState(0);
  const [balance, setBalance] = useState(0);
  const [reason, setReason] = useState('');
  // التسوية كانت مقفولة على `credit` والحوار بيعرض «يرد نقدي» — وعد مش قابل
  // للتنفيذ (مراجعة ميوز، عالي-18). الاختيار بقى بيد المالك.
  const [settle, setSettle] = useState<Settle>('credit');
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
      // مفيش إلغاء وفاتورة عليها عملية معلقة أو في المراجعة (مراجعة ميوز، عالي-20).
      const pending = await pendingOpsForSale(saleId);
      if (pending.some((op) => op.status === 'queued' || op.status === 'review')) {
        throw new Error('pending_exists');
      }
      // نفس حارس حوار التعديل: اختيار `refund` قديم بعد ما الفائض يختفي ما
      // بيتبعتش، والرد لازم يكون موجب وما يعديش الفائض.
      // الخيار مخفي لغير المالك، والحارس هنا كمان: اختيار قديم أو حمولة مبنية
      // خارج الشاشة ما ترفعش `refund` لدور السيرفر بيرفضه كله (ع-4، م-9).
      const wanted = canRefund ? settle : 'credit';
      const wire = settleWire(wanted, canRefund && refund.ok ? refund.piastres : 0, surplus);
      if (wire.problem) throw new Error(wire.problem);
      await submitOp('void_sale', {
        saleId,
        deviceCode: readDeviceCode(),
        baseRev: Number(loaded.sale.rev),
        baseSnapshot: baseSnapshotOf(loaded),
        settle: wire.settle,
        refundAmount: wire.refund,
        reason: reason.trim() === '' ? null : reason.trim(),
        dependsOn: [],
      });
      onDone();
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'unknown';
      // أكواد التسوية بتتعرض بالعربي زي أي كود رفض من السيرفر.
      // (م-18) أي كود رفض بيتعرض بالعربي؛ الكود الخام كان بيطلع زي pending_exists.
      const known = new Set(['refund_required', 'refund_exceeds_surplus', 'pending_exists']);
      setError(known.has(message) ? rejectionText(message) : message);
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
        <>
          {canRefund ? (
            <Select
              label={t('editSummaryCreditLeft')}
              value={settle}
              onChange={(value) => setSettle(value === 'refund' ? 'refund' : 'credit')}
              options={[
                { value: 'credit', label: t('editSummarySettleCredit') },
                { value: 'refund', label: t('editSummarySettleRefund') },
              ]}
            />
          ) : (
            <p className="muted">{t('editSummarySettleCredit')}</p>
          )}
          {canRefund && settle === 'refund' ? (
            <Field
              label={t('editSummaryRefund')}
              value={refundText}
              numeric
              onChange={setRefundText}
            />
          ) : null}
        </>
      ) : null}
      <Field label={t('voidReason')} value={reason} onChange={setReason} />
      {error ? <p className="field__error">{error}</p> : null}
    </Dialog>
  );
}
