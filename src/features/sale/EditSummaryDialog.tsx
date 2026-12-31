/**
 * حوار «قبل/بعد» قبل حفظ التعديل (بند 5): الفرق في المبيعات، حركة النقدية،
 * وأي رصيد دائن — بالنص الصريح قبل الحفظ، ومش بعد ما الفلوس تتحرك.
 */
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { MoneyText } from '../../ui/MoneyText';
import { Select } from '../../ui/Select';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { surplusFor, type SaleDiff, type Settle } from '../../domain/edit';

export interface EditSummaryDialogProps {
  open: boolean;
  diff: SaleDiff | null;
  balanceAfter: number;
  settle: Settle;
  refundText: string;
  onSettle: (settle: Settle) => void;
  onRefundText: (value: string) => void;
  onConfirm: () => void;
  onClose: () => void;
  busy: boolean;
  /** رد الفائض نقدي للمالك بس (0076، ع-4) — الكاشير بيشوف الرصيد الدائن بس. */
  canRefund: boolean;
}

export function EditSummaryDialog({
  open,
  diff,
  balanceAfter,
  settle,
  refundText,
  onSettle,
  onRefundText,
  onConfirm,
  onClose,
  busy,
  canRefund,
}: EditSummaryDialogProps) {
  const surplus = surplusFor(balanceAfter);
  return (
    <Dialog
      open={open}
      title={t('editSummaryTitle')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onConfirm} loading={busy}>
            {t('editSummaryConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t('editSummaryCancel')}
          </Button>
        </>
      }
    >
      {diff ? (
        <dl className="summary">
          <div className="summary__row">
            <dt>{t('editSummarySales')}</dt>
            <dd>
              <MoneyText piastres={diff.totalDelta} />
            </dd>
          </div>
          <div className="summary__row">
            <dt>{t('editSummaryCash')}</dt>
            <dd>
              <MoneyText piastres={diff.cashDelta} />
            </dd>
          </div>
          <div className="summary__row">
            <dt>{t('editSummaryCredit')}</dt>
            <dd>
              <MoneyText piastres={diff.creditDelta} />
            </dd>
          </div>
        </dl>
      ) : null}

      {surplus > 0 ? (
        <>
          <p className="muted">
            {t('editSummaryCreditLeft')}: <MoneyText piastres={surplus} />
          </p>
          {canRefund ? (
            <Select
              label={t('editSummaryCreditLeft')}
              value={settle}
              onChange={(value) => onSettle(value === 'refund' ? 'refund' : 'credit')}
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
              onChange={onRefundText}
            />
          ) : null}
        </>
      ) : null}
    </Dialog>
  );
}
