/**
 * تحميل شاشة الموردين (بند 6): الموردين وأرصدتهم من القاعدة المحلية، وعمليات
 * المرحلة 5 اللي لسه في الطابور (بتظهر «مستنية الرفع»).
 */
import { useCallback, useEffect, useState } from 'react';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId } from '../../data/repos/op-log';
import { listSuppliers, listPendingPhase5Ops } from '../../data/repos/suppliers';
import type { SupplierRow } from '../../domain/suppliers';

export type SuppliersStatus = 'loading' | 'ready' | 'error';

export interface PendingOp {
  opId: string;
  kind: string;
  performedAt: string;
}

export interface SuppliersData {
  status: SuppliersStatus;
  rows: SupplierRow[];
  pending: PendingOp[];
  shopId: string | null;
}

const EMPTY: SuppliersData = { status: 'loading', rows: [], pending: [], shopId: null };

export function useSuppliers() {
  const [data, setData] = useState<SuppliersData>(EMPTY);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    try {
      const shopId = await currentShopId();
      if (!shopId) {
        setData({ ...EMPTY, status: 'ready' });
        return;
      }
      const [rows, pending] = await Promise.all([listSuppliers(shopId), listPendingPhase5Ops()]);
      setData({ status: 'ready', rows, pending, shopId });
    } catch {
      setData((current) => ({ ...current, status: 'error' }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  // صف نزل بالمزامنة (مورد، دفتر، دفعة) = الأرصدة تتحدّث.
  useEffect(() => watchSyncChanges(() => setAttempt((current) => current + 1)), []);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  return { ...data, reload };
}
