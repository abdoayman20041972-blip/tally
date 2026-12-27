/**
 * تصحيح الرصيد الافتتاحي (المرحلة 3، بند 10): المالك بس.
 *
 * النطاق في المرحلة 3 = تصحيح الافتتاحي: القيد لازم يكون للعميل اللي عنده قيد
 * افتتاحي، والمبلغ = الفرق (موجب/سالب) وبحد أقصى قيمة الافتتاحي نفسه، والسبب
 * إلزامي. المسامحة العامة في المرحلة 4.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { balanceSide } from '../../domain/customers';
import { balanceSideText } from './customer-text';
import type { CustomerRow } from '../../domain/customers';
import { adjustBalance } from '../../app/collect-ops';
import { errorCodeKey } from '../sale/sale-errors';

export interface AdjustSheetProps {
  open: boolean;
  row: CustomerRow | null;
  openingAmount: number | null;
  onClose: () => void;
  onDone: () => void;
}

export function AdjustSheet({ open, row, openingAmount, onClose, onDone }: AdjustSheetProps) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [signed, setSigned] = useState<1 | -1>(1);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // الفتح على عميل تاني لازم يبدأ فاضي: كان بيفتح بقيم العميل السابق، فتصحيح
  // بيتكتب على عميل بمبلغ وسبب اتحطوا لعميل تاني (مراجعة ميوز، ع-13).
  useEffect(() => {
    if (!open) return;
    setAmount('');
    setReason('');
    setSigned(1);
    setProblem(null);
  }, [open, row?.id]);

  if (!row) return null;
  if (openingAmount === null) {
    return (
      <Sheet open={open} title={t('adjustTitle')} onClose={onClose}>
        <p className="muted">{t('adjustNoOpening')}</p>
      </Sheet>
    );
  }

  const submit = async () => {
    const parsed = parseMoneyInput(amount);
    if (!parsed.ok) {
      setProblem(t('adjustAmount'));
      return;
    }
    if (parsed.piastres === 0) {
      setProblem(t('adjustZero'));
      return;
    }
    if (reason.trim().length < 3) {
      setProblem(t('adjustReason'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await adjustBalance({
        customerId: row.id,
        amount: parsed.piastres * signed,
        reason,
      });
      onDone();
      onClose();
    } catch (error) {
      // «السقف» مش السبب الوحيد: التصحيح ممكن يترفض لسبب ناقص أو لعدم وجود
      // رصيد افتتاحي، ولكل واحد نصه (مراجعة جيمناي هليوم، عالي-7).
      setProblem(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} title={t('adjustTitle')} onClose={onClose}>
      <p className="muted">{t('adjustIntro')}</p>
      <p className="muted">
        {t('openingTitle')}: <MoneyText piastres={Math.abs(openingAmount)} />{' '}
        {balanceSideText(balanceSide(openingAmount))}
      </p>
      <Field label={t('adjustAmount')} numeric value={amount} onChange={setAmount} />
      <div className="row" role="group">
        <Button variant={signed === 1 ? 'primary' : 'ghost'} onClick={() => setSigned(1)}>
          +
        </Button>
        <Button variant={signed === -1 ? 'primary' : 'ghost'} onClick={() => setSigned(-1)}>
          −
        </Button>
      </div>
      <Field label={t('adjustReason')} value={reason} onChange={setReason} />
      {problem ? (
        <p className="pay__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <Button onClick={() => void submit()} loading={busy} disabled={busy}>
        {t('adjustConfirm')}
      </Button>
    </Sheet>
  );
}
