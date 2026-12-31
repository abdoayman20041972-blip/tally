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
  listDeletableCustomerIds,
  listLockedCustomerIds,
  listPendingCustomerCreates,
  type PendingCustomer,
} from '../../data/repos/customers';
import {
  listCancellableOpeningBalances,
  listOpeningBalanceCustomerIds,
  listBlockedOpeningCancelCustomerIds,
  listPendingOpeningBalanceIds,
  type OpeningCancelTarget,
} from '../../data/repos/customer-opening';
import type { CustomerRow } from '../../domain/customers';

export type CustomersStatus = 'loading' | 'ready' | 'error';

export interface CustomersData {
  status: CustomersStatus;
  rows: CustomerRow[];
  pending: PendingCustomer[];
  lockedIds: string[];
  openingDoneIds: string[];
  /** عليهم قيد افتتاحي في الطابور لسه ما اترفعش. */
  openingPendingIds: string[];
  /** إلغاء رصيدهم الافتتاحي مسموح دلوقتي (قيد افتتاحي وبس في الدفتر) + القيد بعينه. */
  openingCancelTargets: OpeningCancelTarget[];
  /** عليهم إلغاء سابق لسه ما نزلش على الجهاز (في الطابور أو الحذف ما وصلش). */
  openingCancelPendingIds: string[];
  /** عملاء بلا أي فاتورة ولا قيد — دول بس اللي ينفع يتحذفوا (0092). */
  deletableIds: string[];
  shopId: string | null;
}

const EMPTY: CustomersData = {
  status: 'loading',
  rows: [],
  pending: [],
  lockedIds: [],
  openingDoneIds: [],
  openingPendingIds: [],
  openingCancelTargets: [],
  openingCancelPendingIds: [],
  deletableIds: [],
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
      const [
        rows,
        pending,
        lockedIds,
        openingDoneIds,
        openingPendingIds,
        openingCancelTargets,
        openingCancelPendingIds,
        deletableIds,
      ] = await Promise.all([
        listCustomers(shopId),
        listPendingCustomerCreates(),
        listLockedCustomerIds(),
        listOpeningBalanceCustomerIds(shopId),
        listPendingOpeningBalanceIds(),
        listCancellableOpeningBalances(shopId),
        listBlockedOpeningCancelCustomerIds(),
        listDeletableCustomerIds(shopId),
      ]);
      setData({
        status: 'ready',
        rows,
        pending,
        lockedIds,
        openingDoneIds,
        openingPendingIds,
        openingCancelTargets,
        openingCancelPendingIds,
        deletableIds,
        shopId,
      });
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
