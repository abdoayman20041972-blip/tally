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
      <header className="page__head">
        <h1 className="page__title">{t('expensesTitle')}</h1>
        {canManage ? <Button onClick={() => setFormOpen(true)}>{t('expensesAdd')}</Button> : null}
      </header>

      {/* إجمالي الشهر هو رقم الشاشة الأول، وتحته اختيار الشهر والفئات. */}
      <section className="card">
        <p className="stat">
          <span className="stat__label">{t('expensesTotal')}</span>
          <MoneyText piastres={total} strong />
        </p>
        <div className="expenses__tools">
          <Field label={t('expensesMonth')} value={month} onChange={setMonth} type="month" />
          {canManage ? (
            <Button variant="ghost" onClick={() => setCategoriesOpen(true)}>
              {t('expensesCategories')}
            </Button>
          ) : null}
        </div>
        {problem ? (
          <p className="tag tag--warning" role="alert">
            {problem}
          </p>
        ) : null}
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
          <ul className="expenses__list">
            {rows.map((row) => (
              <li className="expense-row" key={row.id}>
                <div className="expense-row__main">
                  <span className="expense-row__category">{row.categoryName}</span>
                  <span className="expense-row__date">{row.businessDate}</span>
                  {row.note ? <span className="expense-row__note">{row.note}</span> : null}
                </div>
                <div className="expense-row__side">
                  <MoneyText piastres={row.amount} strong />
                  {row.status === 'void' ? (
                    <span className="tag tag--muted">{t('expensesVoided')}</span>
                  ) : null}
                </div>
                {canManage && row.status === 'final' ? (
                  <div className="expense-row__actions">
                    <Button variant="ghost" onClick={() => setEditing(row)}>
                      {t('expenseEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => setVoiding(row)}>
                      {t('expensesVoid')}
                    </Button>
                  </div>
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
