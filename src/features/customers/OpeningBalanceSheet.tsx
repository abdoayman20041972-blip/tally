/**
 * الرصيد الافتتاحي (بند 8، قرار الخطة 4): مالك بس، قيد واحد لكل عميل.
 * موجب = «عليه» وسالب = «له»، والقيمة مش صفر. التاريخ تجاري بتوقيت القاهرة،
 * والقيد مش بيدخل مبيعات ولا نقدي (خطة 6.4).
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { cairoBusinessDate } from '../../infra/clock';
import { isBusinessDate, toIsoDate } from '../../domain/dates';
import { parseMoneyInput } from '../../domain/amount-input';
import type { CustomerRow } from '../../domain/customers';

export type BalanceDirection = 'owes' | 'credit';

export interface OpeningBalanceValues {
  amount: number;
  businessDate: string;
  note: string | null;
}

export interface OpeningBalanceSheetProps {
  open: boolean;
  row: CustomerRow | null;
  /** العميل عليه قيد افتتاحي خلاص. */
  alreadyRecorded: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (values: OpeningBalanceValues) => void;
}

export function OpeningBalanceSheet({
  open,
  alreadyRecorded,
  busy,
  onClose,
  onSave,
}: OpeningBalanceSheetProps) {
  const [direction, setDirection] = useState<BalanceDirection>('owes');
  const [amount, setAmount] = useState('');
  const [businessDate, setBusinessDate] = useState(cairoBusinessDate());
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDirection('owes');
    setAmount('');
    setBusinessDate(cairoBusinessDate());
    setNote('');
    setProblem(null);
  }, [open]);

  function submit() {
    const parsed = parseMoneyInput(amount);
    if (!parsed.ok) {
      setProblem(t('openingBadAmount'));
      return;
    }
    if (parsed.piastres === 0) {
      setProblem(t('openingZero'));
      return;
    }
    if (!isBusinessDate(businessDate)) {
      setProblem(t('openingBadDate'));
      return;
    }
    setProblem(null);
    onSave({
      amount: direction === 'owes' ? parsed.piastres : -parsed.piastres,
      // بنبعت التاريخ بأرقام إنجليزية دايمًا، حتى لو المستخدم كتبه بالعربي.
      businessDate: toIsoDate(businessDate),
      note: note.trim() === '' ? null : note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={t('openingTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          {alreadyRecorded ? null : (
            <Button loading={busy} onClick={submit}>
              {t('openingSave')}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            {t('customerCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{t('openingHint')}</p>
      {alreadyRecorded ? (
        <p className="tag tag--warning">{t('openingExists')}</p>
      ) : (
        <>
          <div className="row">
            <Chip active={direction === 'owes'} onClick={() => setDirection('owes')}>
              {t('openingSideOwes')}
            </Chip>
            <Chip active={direction === 'credit'} onClick={() => setDirection('credit')}>
              {t('openingSideCredit')}
            </Chip>
          </div>
          <Field
            label={t('openingAmount')}
            value={amount}
            onChange={setAmount}
            numeric
            inputMode="decimal"
          />
          {/* من غير `numeric`: `inputMode="numeric"` بيمنع كتابة «-» على كيبورد
              أندرويد، والتاريخ محتاجها (مراجعة جيمناي هليوم، عالي-9). */}
          <Field
            label={t('openingDate')}
            value={businessDate}
            onChange={setBusinessDate}
            placeholder="YYYY-MM-DD"
          />
          <Field label={t('openingNote')} value={note} onChange={setNote} maxLength={500} />
          {problem ? (
            <p className="tag tag--warning" role="alert">
              {problem}
            </p>
          ) : null}
        </>
      )}
    </Sheet>
  );
}
