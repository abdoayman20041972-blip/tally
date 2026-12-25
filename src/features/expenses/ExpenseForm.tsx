/**
 * مصروف جديد (بند 7): فئة نشطة + مبلغ + تاريخ + ملاحظة.
 * الفئة الموقوفة مش بتظهر في القايمة أصلًا، والسيرفر بيرفضها لو وصلت.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { ExpenseCategoryRow } from '../../data/repos/expenses';

export interface ExpenseFormProps {
  open: boolean;
  busy: boolean;
  categories: ExpenseCategoryRow[];
  today: string;
  onClose: () => void;
  onSave: (input: {
    categoryId: string;
    amount: number;
    businessDate: string;
    note: string | null;
  }) => void;
}

export function ExpenseForm({ open, busy, categories, today, onClose, onSave }: ExpenseFormProps) {
  const active = categories.filter((row) => row.active);
  // أول فئة نشطة كنص: الاعتماد على المصفوفة نفسها في الـeffect بيعمل لوب،
  // والاعتماد على `active.length` مش دقيق لو الفئات اتغيرت من غير عدد.
  const firstActiveId = active[0]?.id ?? '';
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setCategoryId(firstActiveId);
    setAmount('');
    setDate(today);
    setNote('');
    setProblem(null);
  }, [open, today, firstActiveId]);

  function submit() {
    if (!categoryId) {
      setProblem(t('expenseCategoryRequired'));
      return;
    }
    const piastres = Math.round(Number(amount) * 100);
    if (!Number.isFinite(piastres) || piastres <= 0) {
      setProblem(t('expenseAmountRequired'));
      return;
    }
    setProblem(null);
    onSave({
      categoryId,
      amount: piastres,
      businessDate: date,
      note: note.trim() === '' ? null : note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={t('expenseFormTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('expenseSave')}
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
        options={active.map((row) => ({ value: row.id, label: row.name }))}
        onChange={setCategoryId}
      />
      <Field label={t('expenseAmount')} value={amount} onChange={setAmount} numeric />
      <Field label={t('expenseDate')} value={date} onChange={setDate} type="date" />
      <Field label={t('expenseNote')} value={note} onChange={setNote} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
