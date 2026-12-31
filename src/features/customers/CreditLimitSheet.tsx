/**
 * حد الدين (بند 8): المالك بس بيغيّره، والكاشير بيشوف القيمة في الصف.
 * التلات حالات منفصلة: «بلا حد» (null)، «تنبيه من أول جنيه» (0)، «حد بمبلغ».
 * البوابة بتبعت `credit_limit` و`base_credit_limit` صراحةً — غياب أي واحد
 * = bad_payload، والفرق بينهم بيروح مراجعة مش كتابة.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { moneyInputText, parseMoneyInput } from '../../domain/amount-input';
import { creditLimitState, type CustomerRow } from '../../domain/customers';
import { creditLimitText } from './customer-text';

export type LimitMode = 'none' | 'zero' | 'amount';

export interface CreditLimitSheetProps {
  open: boolean;
  row: CustomerRow | null;
  /** المالك بس بيعدّل — غير كده الورقة عرض بس. */
  canEdit: boolean;
  /** فيه محاولة مستنية موافقة المالك على نفس العميل. */
  locked: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (creditLimit: number | null) => void;
}

export function CreditLimitSheet({
  open,
  row,
  canEdit,
  locked,
  busy,
  onClose,
  onSave,
}: CreditLimitSheetProps) {
  const [mode, setMode] = useState<LimitMode>('none');
  const [amount, setAmount] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !row) return;
    const state = creditLimitState(row.creditLimit);
    setMode(state.kind);
    setAmount(state.kind === 'amount' ? moneyInputText(state.piastres) : '');
    setProblem(null);
  }, [open, row]);

  function submit() {
    if (mode === 'none') {
      onSave(null);
      return;
    }
    if (mode === 'zero') {
      onSave(0);
      return;
    }
    const parsed = parseMoneyInput(amount);
    if (!parsed.ok) {
      setProblem(t('creditBadAmount'));
      return;
    }
    setProblem(null);
    onSave(parsed.piastres);
  }

  const current = row ? creditLimitText(creditLimitState(row.creditLimit)) : '';
  const disabled = !canEdit || locked || busy;

  return (
    <Sheet
      open={open}
      title={t('creditTitle')}
      onClose={onClose}
      footer={
        canEdit ? (
          <div className="row">
            <Button loading={busy} disabled={disabled} onClick={submit}>
              {t('creditSave')}
            </Button>
            <Button variant="ghost" onClick={onClose}>
              {t('customerCancel')}
            </Button>
          </div>
        ) : (
          <div className="row">
            <Button variant="ghost" onClick={onClose}>
              {t('customerCancel')}
            </Button>
          </div>
        )
      }
    >
      <p className="muted">{t('creditCurrent', { value: current })}</p>
      {locked ? <p className="tag tag--warning">{t('creditLocked')}</p> : null}
      {canEdit ? (
        <>
          <div className="row">
            <Chip active={mode === 'none'} onClick={() => setMode('none')}>
              {t('creditModeNone')}
            </Chip>
            <Chip active={mode === 'zero'} onClick={() => setMode('zero')}>
              {t('creditModeZero')}
            </Chip>
            <Chip active={mode === 'amount'} onClick={() => setMode('amount')}>
              {t('creditModeAmount')}
            </Chip>
          </div>
          {mode === 'amount' ? (
            <Field
              label={t('creditAmount')}
              value={amount}
              onChange={setAmount}
              numeric
              inputMode="decimal"
            />
          ) : null}
          {problem ? (
            <p className="tag tag--warning" role="alert">
              {problem}
            </p>
          ) : null}
        </>
      ) : (
        <p className="muted">{t('creditOwnerOnly')}</p>
      )}
    </Sheet>
  );
}
