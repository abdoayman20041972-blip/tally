/**
 * شاشة المصروفات (بند 7): فلتر شهر + قايمة + إضافة + إلغاء بسبب + إدارة الفئات.
 * الإلغاء مش حذف: الصف بيفضل معلَّم، ومش بيدخل في إجمالي الشهر.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import { ScreenGate } from '../permissions/ScreenGate';
import { VoidReasonSheet } from '../suppliers/VoidReasonSheet';
import { rejectionText } from '../../ui/rejection-text';
import { currentMonthLocal, todayLocal } from '../../domain/dates';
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

function ExpensesPageInner() {
  const [month, setMonth] = useState(currentMonthLocal());
  const { status, rows, categories, pending, shopId, reload } = useExpenses(month);
  const permissions = usePermissions();
  const canManage = permissions.can('manage_expenses');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [voiding, setVoiding] = useState<ExpenseRow | null>(null);
  const [editing, setEditing] = useState<ExpenseRow | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // تاريخ الجهاز مش UTC: بين منتصف الليل و02:00 القاهرة كان بيسجّل يوم أمس.
  const today = todayLocal();
  const total = rows
    .filter((row) => row.status === 'final')
    .reduce((sum, row) => sum + row.amount, 0);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      setFormOpen(false);
      setVoiding(null);
      setEditing(null);
      reload();
    } catch (error) {
      // رفض البوابة كان بيضيع في صمت: الورقة بتقفل والصف ما بيتغيّرش.
      setProblem(rejectionText(error instanceof Error ? error.message : String(error)));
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
        {problem ? (
          <p className="tag tag--warning" role="alert">
            {problem}
          </p>
        ) : null}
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
      {/* الإلغاء بسبب (بند 2 و7): `Confirm` كانت بتبعت `reason = null`، والسيرفر
          بقى بيرفضه `reason_required` — نفس ورقة سبب الشراء والدفعة. */}
      <VoidReasonSheet
        open={voiding !== null}
        busy={busy}
        title={t('expenseVoidTitle')}
        body={t('expenseVoidBody')}
        actions={[{ label: t('expenseVoidConfirm'), variant: 'danger' }]}
        onClose={() => setVoiding(null)}
        onConfirm={(reason) => {
          const row = voiding;
          if (row) void run(() => voidExpense(row.id, row.rev, reason));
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

/** الشاشة محروسة بصلاحية `manage_expenses` — فتح الرابط بالكتابة بيرجع للرئيسية. */
export function ExpensesPage() {
  return (
    <ScreenGate permission="manage_expenses">
      <ExpensesPageInner />
    </ScreenGate>
  );
}
