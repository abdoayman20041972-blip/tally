/**
 * مصروفات الشهر وفئاتها (المرحلة 5، بند 7): القراءة من القاعدة المحلية،
 * والكتابة من البوابة الواحدة بأنواع 0060/0063.
 *
 * الإلغاء مش حذف: الصف بيفضل بـ`status = 'void'` والسبب، ومش بيدخل في إجمالي
 * الشهر. والفئة الموقوفة ما بتقبلش مصروف جديد.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import { listQueued, type QueueDb, type QueueTx } from './pending-ops';

export interface ExpenseReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

export interface ExpenseDeps {
  db?: QueueDb;
  nudge?: () => void;
}

export interface ExpenseRow {
  id: string;
  categoryId: string | null;
  categoryName: string;
  amount: number;
  businessDate: string;
  note: string | null;
  status: 'final' | 'void';
  rev: number;
}

export interface ExpenseCategoryRow {
  id: string;
  name: string;
  active: boolean;
  rev: number;
}

function readDb(db?: ExpenseReadDb): ExpenseReadDb {
  return db ?? (getDb() as unknown as ExpenseReadDb);
}

function writeDeps(deps: ExpenseDeps): { db?: QueueDb; nudge?: () => void } {
  const out: { db?: QueueDb; nudge?: () => void } = {};
  if (deps.db) out.db = deps.db;
  if (deps.nudge) out.nudge = deps.nudge;
  return out;
}

interface ExpenseDbRow {
  id: string;
  category_id: string | null;
  category_name_snapshot: string | null;
  category: string;
  amount: number;
  business_date: string;
  note: string | null;
  status: string;
  rev: number;
}

/** مصروفات شهر واحد (`YYYY-MM`) — الفلتر على بادئة التاريخ. */
export async function listExpenses(
  shopId: string,
  month: string,
  db?: ExpenseReadDb,
): Promise<ExpenseRow[]> {
  const rows = await readDb(db).getAll<ExpenseDbRow>(
    `SELECT e.id, e.category_id, e.category_name_snapshot, e.category, e.amount,
            e.business_date, e.note, e.status, e.rev
       FROM expenses e
      WHERE e.shop_id = ? AND substr(e.business_date, 1, 7) = ?
      ORDER BY e.business_date DESC, e.created_at DESC`,
    [shopId, month],
  );
  return rows.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    // اللقطة الأول: تعديل اسم الفئة بعدين ما بيغيّرش كشوف الشهور القديمة.
    categoryName: row.category_name_snapshot ?? row.category,
    amount: Number(row.amount ?? 0),
    businessDate: row.business_date,
    note: row.note,
    status: row.status === 'void' ? 'void' : 'final',
    rev: Number(row.rev ?? 0),
  }));
}

export async function listExpenseCategories(
  shopId: string,
  db?: ExpenseReadDb,
): Promise<ExpenseCategoryRow[]> {
  const rows = await readDb(db).getAll<{ id: string; name: string; active: number; rev: number }>(
    `SELECT id, name, active, rev FROM expense_categories WHERE shop_id = ? ORDER BY name`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    active: Boolean(row.active),
    rev: Number(row.rev ?? 0),
  }));
}

/** مصروفات لسه في الطابور — بتظهر «مستنية الرفع» لحد ما تنزل بالمزامنة. */
export async function listPendingExpenses(
  db?: QueueTx,
): Promise<{ opId: string; kind: string; amount: number; performedAt: string }[]> {
  const queue = db ?? (getDb() as unknown as QueueDb);
  const ops = await listQueued(queue);
  return ops
    .filter((op) => op.kind === 'record_expense' || op.kind === 'edit_expense')
    .map((op) => ({
      opId: op.opId,
      kind: op.kind,
      amount: Number(op.payload.amount ?? 0),
      performedAt: op.performedAt,
    }));
}

export async function recordExpense(
  input: {
    shopId: string;
    categoryId: string;
    amount: number;
    businessDate: string;
    note?: string | null;
  },
  deps: ExpenseDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'record_expense',
    {
      expense_id: crypto.randomUUID(),
      shop_id: input.shopId,
      category_id: input.categoryId,
      amount: input.amount,
      business_date: input.businessDate,
      note: input.note ?? null,
    },
    writeDeps(deps),
  );
  return opId;
}

/** تعديل مصروف: بيتحدّث بزيادة `rev` وسجل مراجعة، والسبب اختياري. */
export async function editExpense(
  expenseId: string,
  baseRev: number,
  changes: {
    categoryId?: string;
    amount?: number;
    businessDate?: string;
    note?: string | null;
    reason?: string | null;
  },
  deps: ExpenseDeps = {},
): Promise<string> {
  const values: Record<string, unknown> = { expense_id: expenseId, base_rev: baseRev };
  if (changes.categoryId !== undefined) values.category_id = changes.categoryId;
  if (changes.amount !== undefined) values.amount = changes.amount;
  if (changes.businessDate !== undefined) values.business_date = changes.businessDate;
  if (changes.note !== undefined) values.note = changes.note;
  if (changes.reason !== undefined) values.reason = changes.reason;
  const { opId } = await submitOp('edit_expense', values, writeDeps(deps));
  return opId;
}

export async function voidExpense(
  expenseId: string,
  baseRev: number,
  reason: string | null,
  deps: ExpenseDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'void_expense',
    { expense_id: expenseId, base_rev: baseRev, reason },
    writeDeps(deps),
  );
  return opId;
}

export async function createExpenseCategory(
  input: { shopId: string; name: string },
  deps: ExpenseDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'create_expense_category',
    {
      category_id: crypto.randomUUID(),
      shop_id: input.shopId,
      name: input.name,
    },
    writeDeps(deps),
  );
  return opId;
}

export async function setExpenseCategoryActive(
  categoryId: string,
  baseRev: number,
  active: boolean,
  deps: ExpenseDeps = {},
): Promise<string> {
  const { opId } = await submitOp(
    'set_expense_category_active',
    { category_id: categoryId, base_rev: baseRev, active },
    writeDeps(deps),
  );
  return opId;
}
