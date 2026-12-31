/**
 * تعديل مصروف (بند 7): نفس البوابة، والصف بيتحدّث بزيادة `rev` وسجل مراجعة،
 * مش حذف وإعادة كتابة. السبب اختياري هنا لأن التعديل مش إلغاء، لكنه بيتسجل
 * لو المستخدم كتبه.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { ExpenseCategoryRow, ExpenseRow } from '../../data/repos/expenses';

export interface ExpenseEditSheetProps {
  open: boolean;
  busy: boolean;
  row: ExpenseRow | null;
  categories: ExpenseCategoryRow[];
  onClose: () => void;
  onSave: (input: {
    categoryId: string;
    amount: number;
    businessDate: string;
    note: string | null;
    reason: string | null;
  }) => void;
}

export function ExpenseEditSheet({
  open,
  busy,
  row,
  categories,
  onClose,
  onSave,
}: ExpenseEditSheetProps) {
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !row) return;
    setCategoryId(row.categoryId ?? '');
    setAmount(formatMoney(row.amount));
    setDate(row.businessDate);
    setNote(row.note ?? '');
    setReason('');
    setProblem(null);
  }, [open, row]);

  // الفئة الحالية بتفضل في القايمة حتى لو بقت موقوفة: المصروف القديم شايلها.
  const options = categories.filter((item) => item.active || item.id === row?.categoryId);

  function submit() {
    if (!row) return;
    if (!categoryId) {
      setProblem(t('expenseCategoryRequired'));
      return;
    }
    const piastres = Math.round(Number(amount.replace(/,/g, '')) * 100);
    if (!Number.isFinite(piastres) || piastres <= 0) {
      setProblem(t('expenseAmountRequired'));
      return;
    }
    setProblem(null);
    // `''` = امسح الملاحظة، و`null` = سيبها زي ما هي (عقد 0058/0063).
    onSave({
      categoryId,
      amount: piastres,
      businessDate: date,
      note: note.trim(),
      reason: reason.trim() === '' ? null : reason.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={t('expenseEditTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('suppliersSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <Select
        label={t('expenseCategory')}
        value={categoryId}
        onChange={setCategoryId}
        options={options.map((item) => ({ value: item.id, label: item.name }))}
      />
      <Field label={t('expenseAmount')} value={amount} onChange={setAmount} numeric />
      <Field label={t('expenseDate')} value={date} onChange={setDate} type="date" />
      <Field label={t('expenseNote')} value={note} onChange={setNote} maxLength={500} />
      <Field label={t('adjustDebtReason')} value={reason} onChange={setReason} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
