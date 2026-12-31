/**
 * أوراق المرحلة 4 على شاشة العملاء: كشف العميل ومسامحة الدين — مقسومة من
 * `CustomersPage` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { readDeviceCode } from '../../data/repos/device';
import type { CustomerRow } from '../../domain/customers';
import { CustomerHistory } from './CustomerHistory';
import { ForgiveSheet } from './ForgiveSheet';

export interface CustomerHistorySheetsProps {
  historyRow: CustomerRow | null;
  forgiveRow: CustomerRow | null;
  isOwner: boolean;
  canVoidCollection: boolean;
  onCloseHistory: () => void;
  onCloseForgive: () => void;
  onForgiven: () => void;
}

export function CustomerHistorySheets(props: CustomerHistorySheetsProps) {
  const { historyRow, forgiveRow, isOwner, canVoidCollection } = props;
  return (
    <>
      <Sheet
        open={historyRow !== null}
        title={t('customerHistoryTitle')}
        onClose={props.onCloseHistory}
      >
        {historyRow ? (
          <CustomerHistory
            customerId={historyRow.id}
            // (م-19) كود الجهاز الحقيقي بدل null: السيرفر بيسجّل منفّذ إلغاء
            // التحصيل، والـnull كان بيمنع فحص الجهاز.
            deviceCode={readDeviceCode()}
            canVoidCollection={canVoidCollection}
            isOwner={isOwner}
          />
        ) : null}
      </Sheet>

      {forgiveRow ? (
        <ForgiveSheet
          customerId={forgiveRow.id}
          balance={Number(forgiveRow.balance)}
          deviceCode={readDeviceCode()}
          open
          onClose={props.onCloseForgive}
          onDone={props.onForgiven}
        />
      ) : null}
    </>
  );
}
