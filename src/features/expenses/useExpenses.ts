/**
 * تحميل شاشة المصروفات (بند 7): مصروفات الشهر، الفئات، والمصروفات اللي لسه
 * في الطابور.
 */
import { useCallback, useEffect, useState } from 'react';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId } from '../../data/repos/op-log';
import {
  listExpenseCategories,
  listExpenses,
  listPendingExpenses,
  type ExpenseCategoryRow,
  type ExpenseRow,
} from '../../data/repos/expenses';

export interface ExpensesData {
  status: 'loading' | 'ready' | 'error';
  rows: ExpenseRow[];
  categories: ExpenseCategoryRow[];
  pending: { opId: string; kind: string; amount: number; performedAt: string }[];
  shopId: string | null;
}

const EMPTY: ExpensesData = {
  status: 'loading',
  rows: [],
  categories: [],
  pending: [],
  shopId: null,
};

export function useExpenses(month: string) {
  const [data, setData] = useState<ExpensesData>(EMPTY);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    try {
      const shopId = await currentShopId();
      if (!shopId) {
        setData({ ...EMPTY, status: 'ready' });
        return;
      }
      const [rows, categories, pending] = await Promise.all([
        listExpenses(shopId, month),
        listExpenseCategories(shopId),
        listPendingExpenses(),
      ]);
      setData({ status: 'ready', rows, categories, pending, shopId });
    } catch {
      setData((current) => ({ ...current, status: 'error' }));
    }
  }, [month]);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  useEffect(() => watchSyncChanges(() => setAttempt((value) => value + 1)), []);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...data, reload };
}
