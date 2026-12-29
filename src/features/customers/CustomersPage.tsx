/**
 * شاشة العملاء (المرحلة 2، بند 8). القراءة من القاعدة المحلية، والكتابة كلها
 * من بوابة الكتابة: الإضافة بـ`add_customer`، والتعديل والإيقاف وحد الدين
 * والرصيد الافتتاحي للمالك بس. السيرفر بيفرض نفس القاعدة (0031 و0034).
 */
import { useMemo, useState } from 'react';
import { runWithBusy } from './run-with-busy';
import { Navigate } from 'react-router-dom';
import { Dialog } from '../../ui/Dialog';
import { Loading } from '../../ui/Loading';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { toastStore } from '../../ui/toast-store';
import { usePermissions } from '../permissions/usePermissions';
import {
  balanceSide,
  filterCustomers,
  type CustomerRow,
  type SortMode,
} from '../../domain/customers';
import { formatMoney } from '../../domain/money';
import { balanceSideText } from './customer-text';
import { deleteCustomer, setCreditLimit, setCustomerActive } from '../../data/repos/customers';
import { cancelOpeningBalance, recordOpeningBalance } from '../../data/repos/customer-opening';
import { CustomersView } from './CustomersView';
import { CollectSheet } from './CollectSheet';
import { AdjustSheet } from './AdjustSheet';
import { openingBalance } from '../../data/repos/customer-ledger';
import { CustomerHistorySheets } from './CustomerHistorySheets';
import { CustomerForm, type CustomerFormValues } from './CustomerForm';
import { saveCustomerForm } from './save-customer-form';
import { CreditLimitSheet } from './CreditLimitSheet';
import { DeleteCustomerDialog } from './DeleteCustomerDialog';
import { OpeningBalanceSheet, type OpeningBalanceValues } from './OpeningBalanceSheet';
import { useCustomers } from './useCustomers';

export function CustomersPage() {
  const permissions = usePermissions();
  const data = useCustomers();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortMode>('owed');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerRow | null>(null);
  const [stopping, setStopping] = useState<CustomerRow | null>(null);
  // حذف عميل بلا حركة (0092): الزرار بيفتح تحذير، والتأكيد هو اللي بيبعت.
  const [deleting, setDeleting] = useState<CustomerRow | null>(null);
  // المرحلة 4: كشف العميل (بند 8) ومسامحة الدين (بند 11).
  const [historyRow, setHistoryRow] = useState<CustomerRow | null>(null);
  const [forgiveRow, setForgiveRow] = useState<CustomerRow | null>(null);
  const [limitRow, setLimitRow] = useState<CustomerRow | null>(null);
  const [openingRow, setOpeningRow] = useState<CustomerRow | null>(null);
  const [cancelling, setCancelling] = useState<CustomerRow | null>(null);
  const [collectRow, setCollectRow] = useState<CustomerRow | null>(null);
  const [adjustRow, setAdjustRow] = useState<CustomerRow | null>(null);
  const [openingAmount, setOpeningAmount] = useState<number | null>(null);
  const cancelTargets = data.openingCancelTargets;

  const rows = useMemo(() => filterCustomers(data.rows, query, sort), [data.rows, query, sort]);

  if (permissions.status === 'loading') return <Loading rows={2} />;
  if (permissions.status === 'error') return <Navigate to="/" replace />;

  // الإضافة لوحدها بمفتاح الكاشير؛ التعديل والإيقاف مالك-بس على السيرفر في
  // 0034، فالشاشة ما بتدّيش الكاشير زرار بيرجع مرفوض.
  const canAdd = permissions.can('add_customer');
  const isOwner = permissions.role === 'owner';

  const run = (key: string, work: () => Promise<unknown>, done: string) =>
    runWithBusy(key, work, done, setBusyId, data.reload);

  return (
    <>
      <CustomersView
        rows={rows}
        pending={data.pending}
        lockedIds={data.lockedIds}
        openingDoneIds={data.openingDoneIds}
        openingPendingIds={data.openingPendingIds}
        openingCancelIds={cancelTargets.map((target) => target.customerId)}
        openingCancelPendingIds={data.openingCancelPendingIds}
        query={query}
        sort={sort}
        status={data.status}
        canAdd={canAdd}
        canEdit={isOwner}
        canSetLimit={isOwner}
        busyId={busyId}
        onQueryChange={setQuery}
        onSortChange={setSort}
        onAdd={() => {
          setEditing(null);
          setFormOpen(true);
        }}
        onRetry={data.reload}
        onEdit={(row) => {
          setEditing(row);
          setFormOpen(true);
        }}
        onToggle={(row) => setStopping(row)}
        onCreditLimit={(row) => setLimitRow(row)}
        onOpeningBalance={(row) => setOpeningRow(row)}
        onCancelOpeningBalance={(row) => setCancelling(row)}
        canCollect={permissions.can('collect_debt')}
        canVoidCollection={permissions.can('void_collection')}
        onCollect={(row) => setCollectRow(row)}
        canAdjust={isOwner}
        onAdjust={(row) => {
          void openingBalance(row.id).then((entry) => {
            setOpeningAmount(entry?.amount ?? null);
            setAdjustRow(row);
          });
        }}
        onHistory={(row) => setHistoryRow(row)}
        onForgive={isOwner ? (row) => setForgiveRow(row) : null}
        canDelete={isOwner}
        deletableIds={data.deletableIds}
        onDelete={(row) => setDeleting(row)}
      />

      {/* المرحلة 3: السداد وإلغاء التحصيل، وتصحيح الرصيد الافتتاحي. */}
      <CollectSheet
        open={collectRow !== null}
        row={collectRow}
        canCollect={permissions.can('collect_debt')}
        canVoid={permissions.can('void_collection')}
        onClose={() => setCollectRow(null)}
        onDone={(message) => {
          toastStore.push(message, { tone: 'success' });
          data.reload();
        }}
      />

      <AdjustSheet
        open={adjustRow !== null}
        row={adjustRow}
        openingAmount={openingAmount}
        onClose={() => setAdjustRow(null)}
        onDone={() => {
          toastStore.push(t('adjustTitle'), { tone: 'success' });
          data.reload();
        }}
      />

      <CustomerForm
        open={formOpen}
        row={editing}
        busy={busyId === 'form'}
        onClose={() => setFormOpen(false)}
        onSave={(values: CustomerFormValues) => {
          const row = editing;
          setFormOpen(false);
          void saveCustomerForm(row, values, run);
        }}
      />

      <Dialog
        open={stopping !== null}
        title={stopping?.active === false ? t('customerResumeTitle') : t('customerStopTitle')}
        onClose={() => setStopping(null)}
        actions={
          <div className="row">
            <Button
              variant={stopping?.active === false ? 'primary' : 'danger'}
              onClick={() => {
                const row = stopping;
                setStopping(null);
                if (!row) return;
                void run(
                  `toggle-${row.id}`,
                  () => setCustomerActive(row.id, !row.active),
                  row.active ? t('customerStoppedToast') : t('customerResumedToast'),
                );
              }}
            >
              {stopping?.active === false ? t('customerResumeConfirm') : t('customerStopConfirm')}
            </Button>
            <Button variant="ghost" onClick={() => setStopping(null)}>
              {t('customerCancel')}
            </Button>
          </div>
        }
      >
        <p className="muted">
          {stopping?.active === false ? t('customerResumeBody') : t('customerStopBody')}
        </p>
      </Dialog>

      <DeleteCustomerDialog
        name={deleting?.name ?? null}
        busy={busyId === `delete-${deleting?.id ?? ''}`}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const row = deleting;
          setDeleting(null);
          if (!row) return;
          void run(`delete-${row.id}`, () => deleteCustomer(row.id), t('customerDeleteDone'));
        }}
      />

      <CreditLimitSheet
        open={limitRow !== null}
        row={limitRow}
        canEdit={isOwner}
        locked={limitRow !== null && data.lockedIds.includes(limitRow.id)}
        busy={busyId === `credit-${limitRow?.id ?? ''}`}
        onClose={() => setLimitRow(null)}
        onSave={(creditLimit) => {
          const row = limitRow;
          setLimitRow(null);
          if (!row) return;
          void run(
            `credit-${row.id}`,
            () => setCreditLimit(row.id, creditLimit, row.creditLimit),
            t('creditSaved'),
          );
        }}
      />

      {/* إلغاء الرصيد الافتتاحي: مسح للقيد عشان يتكتب من جديد صح. التأكيد
          بيقول الحقيقة — مسح مش قيد تصحيح — والشرط (مفيش قيود تانية) مكتوب. */}
      <Dialog
        open={cancelling !== null}
        title={t('openingCancelTitle')}
        onClose={() => setCancelling(null)}
        actions={
          <div className="row">
            <Button
              variant="danger"
              onClick={() => {
                const row = cancelling;
                setCancelling(null);
                if (!row) return;
                const target = cancelTargets.find((item) => item.customerId === row.id);
                if (!target) return;
                void run(
                  `opening-cancel-${row.id}`,
                  () => cancelOpeningBalance(target),
                  t('openingCancelQueued'),
                );
              }}
            >
              {t('openingCancelConfirm')}
            </Button>
            <Button variant="ghost" onClick={() => setCancelling(null)}>
              {t('customerCancel')}
            </Button>
          </div>
        }
      >
        <p className="muted">
          {t('openingCancelBody', {
            name: cancelling?.name ?? '',
            amount: formatMoney(Math.abs(cancelling?.balance ?? 0)),
            side: balanceSideText(balanceSide(cancelling?.balance ?? 0)),
          })}
        </p>
      </Dialog>

      <OpeningBalanceSheet
        open={openingRow !== null}
        row={openingRow}
        alreadyRecorded={openingRow !== null && data.openingDoneIds.includes(openingRow.id)}
        busy={busyId === `opening-${openingRow?.id ?? ''}`}
        onClose={() => setOpeningRow(null)}
        onSave={(values: OpeningBalanceValues) => {
          const row = openingRow;
          setOpeningRow(null);
          if (!row) return;
          void run(
            `opening-${row.id}`,
            () =>
              recordOpeningBalance({
                customerId: row.id,
                amount: values.amount,
                businessDate: values.businessDate,
                ...(values.note === null ? {} : { note: values.note }),
              }),
            t('openingSaved'),
          );
        }}
      />
      <CustomerHistorySheets
        historyRow={historyRow}
        forgiveRow={forgiveRow}
        isOwner={isOwner}
        canVoidCollection={isOwner || permissions.can('void_collection')}
        onCloseHistory={() => setHistoryRow(null)}
        onCloseForgive={() => setForgiveRow(null)}
        onForgiven={() => {
          setForgiveRow(null);
          data.reload();
        }}
      />
    </>
  );
}
