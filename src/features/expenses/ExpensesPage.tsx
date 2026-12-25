/**
 * شاشة المصروفات (بند 7): فلتر شهر + قايمة + إضافة + إلغاء بسبب + إدارة الفئات.
 * الإلغاء مش حذف: الصف بيفضل معلَّم، ومش بيدخل في إجمالي الشهر.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import {
  createExpenseCategory,
  editExpense,
  recordExpense,
  setExpenseCategoryActive,
  voidExpense,
  type ExpenseRow,
} from '../../data/repos/expenses';
import { useExpenses } from './useExpenses';
import { ExpenseForm } from './ExpenseForm';
import { ExpenseEditSheet } from './ExpenseEditSheet';
import { CategoriesSheet } from './CategoriesSheet';

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export function ExpensesPage() {
  const [month, setMonth] = useState(currentMonth());
  const { status, rows, categories, pending, shopId, reload } = useExpenses(month);
  const permissions = usePermissions();
  const canManage = permissions.can('manage_expenses');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [voiding, setVoiding] = useState<ExpenseRow | null>(null);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);

  const today = new Date().toISOString().slice(0, 10);
  const total = rows
    .filter((row) => row.status === 'final')
    .reduce((sum, row) => sum + row.amount, 0);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      setFormOpen(false);
      setVoiding(null);
      setEditing(null);
      reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('expensesTitle')}</h1>
        <p className="muted">{t('expensesIntro')}</p>
        <Field label={t('expensesMonth')} value={month} onChange={setMonth} type="month" />
        <p className="customers__balance">
          {t('expensesTotal')}: <MoneyText piastres={total} strong />
        </p>
        <div className="row">
          {canManage ? (
            <>
              <Button onClick={() => setFormOpen(true)}>{t('expensesAdd')}</Button>
              <Button variant="ghost" onClick={() => setCategoriesOpen(true)}>
                {t('expensesCategories')}
              </Button>
            </>
          ) : null}
        </div>
      </section>

      {status === 'loading' ? <Loading rows={3} /> : null}
      {status === 'error' ? <ErrorState title={t('expensesLoadFailed')} onRetry={reload} /> : null}

      {status === 'ready' && rows.length === 0 && pending.length === 0 ? (
        <section className="card">
          <EmptyState title={t('expensesEmptyTitle')} hint={t('expensesEmptyHint')} />
        </section>
      ) : null}

      {pending.length > 0 ? (
        <section className="card">
          <p className="muted">
            {pending.length} {t('wastePendingUpload')} — {t('opPendingHint')}
          </p>
        </section>
      ) : null}

      {rows.length > 0 ? (
        <section className="card">
          <ul className="list">
            {rows.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  {/* التاريخ والفئة بفاصل: في RTL بيلزقوا في بعض من غيره. */}
                  <span>
                    {row.businessDate} · {row.categoryName}
                  </span>
                  {row.status === 'void' ? (
                    <span className="chip">{t('expensesVoided')}</span>
                  ) : null}
                  {row.note ? <span className="muted">{row.note}</span> : null}
                </div>
                <MoneyText piastres={row.amount} strong />
                {canManage && row.status === 'final' ? (
                  <>
                    <Button variant="ghost" onClick={() => setEditing(row)}>
                      {t('expenseEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => setVoiding(row)}>
                      {t('expensesVoid')}
                    </Button>
                  </>
                ) : null}
                {voiding?.id === row.id ? (
                  <Confirm
                    confirmLabel={t('expenseVoidConfirm')}
                    cancelLabel={t('suppliersCancel')}
                    busy={busy}
                    onConfirm={() => void run(() => voidExpense(row.id, row.rev, null))}
                    onCancel={() => setVoiding(null)}
                  >
                    {t('expenseVoidBody')}
                  </Confirm>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <ExpenseForm
        open={formOpen}
        busy={busy}
        categories={categories}
        today={today}
        onClose={() => setFormOpen(false)}
        onSave={(input) => {
          if (!shopId) return;
          void run(() => recordExpense({ shopId, ...input }));
        }}
      />
      <ExpenseEditSheet
        open={editing !== null}
        busy={busy}
        row={editing}
        categories={categories}
        onClose={() => setEditing(null)}
        onSave={(input) => {
          const row = editing;
          if (!row) return;
          void run(() =>
            editExpense(row.id, row.rev, {
              categoryId: input.categoryId,
              amount: input.amount,
              businessDate: input.businessDate,
              note: input.note,
              reason: input.reason,
            }),
          );
        }}
      />
      <CategoriesSheet
        open={categoriesOpen}
        busy={busy}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onAdd={(name) => {
          if (!shopId) return;
          void run(() => createExpenseCategory({ shopId, name }));
        }}
        onToggle={(row) => void run(() => setExpenseCategoryActive(row.id, row.rev, !row.active))}
      />
    </div>
  );
}
