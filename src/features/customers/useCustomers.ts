/**
 * تحميل شاشة العملاء (بند 8): العملاء وأرصدتهم من القاعدة المحلية، والإنشاءات
 * المستنية الرفع من `pending_ops`، والقيود الافتتاحية، والحقول المقفولة
 * (عملية مستنية موافقة المالك).
 */
import { useCallback, useEffect, useState } from 'react';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId } from '../../data/repos/op-log';
import {
  listCustomers,
  listLockedCustomerIds,
  listOpeningBalanceCustomerIds,
  listPendingCustomerCreates,
  type PendingCustomer,
} from '../../data/repos/customers';
import type { CustomerRow } from '../../domain/customers';

export type CustomersStatus = 'loading' | 'ready' | 'error';

export interface CustomersData {
  status: CustomersStatus;
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  openingDoneIds: string[];
  shopId: string | null;
}

const EMPTY: CustomersData = {
  status: 'loading',
  rows: [],
  pending: [],
  lockedIds: [],
  openingDoneIds: [],
  shopId: null,
};

export function useCustomers() {
  const [data, setData] = useState<CustomersData>(EMPTY);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    try {
      const shopId = await currentShopId();
      if (!shopId) {
        // مفيش محل معروف على الجهاز: قايمة فاضية مش شاشة خطأ.
        setData({ ...EMPTY, status: 'ready' });
        return;
      }
      const [rows, pending, lockedIds, openingDoneIds] = await Promise.all([
        listCustomers(shopId),
        listPendingCustomerCreates(),
        listLockedCustomerIds(),
        listOpeningBalanceCustomerIds(shopId),
      ]);
      setData({ status: 'ready', rows, pending, lockedIds, openingDoneIds, shopId });
    } catch {
      setData((current) => ({ ...current, status: 'error' }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  // صف نزل بالمزامنة (عميل، قيد افتتاحي، قرار مراجعة) = القايمة تتحدّث.
  useEffect(() => {
    return watchSyncChanges(() => setAttempt((current) => current + 1));
  }, []);

  const reload = useCallback(() => setAttempt((current) => current + 1), []);

  return { ...data, reload };
}
