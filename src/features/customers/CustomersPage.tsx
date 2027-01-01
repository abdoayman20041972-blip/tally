/**
 * شاشة العملاء (المرحلة 2، بند 8). القراءة من القاعدة المحلية، والكتابة كلها
 * من بوابة الكتابة: الإضافة بـ`add_customer`، والتعديل والإيقاف وحد الدين
 * والرصيد الافتتاحي للمالك بس. السيرفر بيفرض نفس القاعدة (0031 و0034).
 *
 * تبسيط 1 يناير 2027: الصف فيه فعل أساسي واحد وزر «⋮» بيفتح ورقة كل الأفعال
 * (`CustomerActionsSheet`). كل المعالجات تحت زي ما هي — الورقة بتنادي نفس
 * الدوال، فمفيش منطق اتغير ومفيش صلاحية اتغيرت.
 */
import { useMemo, useState } from 'react';
import { runWithBusy } from './run-with-busy';
import { Navigate } from 'react-router-dom';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import { toastStore } from '../../ui/toast-store';
import { usePermissions } from '../permissions/usePermissions';
import {
  filterCustomers,
  openingCancelState,
  type CustomerRow,
  type SortMode,
} from '../../domain/customers';
import { deleteCustomer, setCreditLimit, setCustomerActive } from '../../data/repos/customers';
import { cancelOpeningBalance, recordOpeningBalance } from '../../data/repos/customer-opening';
import { openingBalance } from '../../data/repos/customer-ledger';
import { CustomersView } from './CustomersView';
import { CustomerActionsSheet } from './CustomerActionsSheet';
import { CollectSheet } from './CollectSheet';
import { AdjustSheet } from './AdjustSheet';
import { CustomerHistorySheets } from './CustomerHistorySheets';
import { CustomerForm, type CustomerFormValues } from './CustomerForm';
import { saveCustomerForm } from './save-customer-form';
import { CreditLimitSheet } from './CreditLimitSheet';
import { DeleteCustomerDialog } from './DeleteCustomerDialog';
import { CancelOpeningDialog, StopCustomerDialog } from './CustomerConfirmDialogs';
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
  // ورقة كل الأفعال (تبسيط 1 يناير 2027).
  const [actionsRow, setActionsRow] = useState<CustomerRow | null>(null);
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

  const actionCancelState = actionsRow
    ? openingCancelState({
        done: data.openingDoneIds.includes(actionsRow.id),
        pending: data.openingCancelPendingIds.includes(actionsRow.id),
        cancellable: cancelTargets.some((target) => target.customerId === actionsRow.id),
      })
    : 'none';

  return (
    <>
      <CustomersView
        rows={rows}
        pending={data.pending}
        lockedIds={data.lockedIds}
        total={data.rows.length + data.pending.length}
        query={query}
        sort={sort}
        status={data.status}
        canAdd={canAdd}
        canCollect={permissions.can('collect_debt')}
        canVoidCollection={permissions.can('void_collection')}
        onQueryChange={setQuery}
        onSortChange={setSort}
        onAdd={() => {
          setEditing(null);
          setFormOpen(true);
        }}
        onRetry={data.reload}
        onCollect={(row) => setCollectRow(row)}
        onHistory={(row) => setHistoryRow(row)}
        onMore={(row) => setActionsRow(row)}
      />

      {/* ورقة كل الأفعال: نفس معالجات الصفحة، بصلاحياتها زي ما هي. */}
      <CustomerActionsSheet
        row={actionsRow}
        locked={actionsRow !== null && data.lockedIds.includes(actionsRow.id)}
        openingDone={actionsRow !== null && data.openingDoneIds.includes(actionsRow.id)}
        openingPending={actionsRow !== null && data.openingPendingIds.includes(actionsRow.id)}
        cancelState={actionCancelState}
        deletable={actionsRow !== null && data.deletableIds.includes(actionsRow.id)}
        canEdit={isOwner}
        canSetLimit={isOwner}
        canCollect={permissions.can('collect_debt')}
        canVoidCollection={permissions.can('void_collection')}
        canAdjust={isOwner}
        canDelete={isOwner}
        busyId={busyId}
        onClose={() => setActionsRow(null)}
        onEdit={(row) => {
          setEditing(row);
          setFormOpen(true);
        }}
        onToggle={(row) => setStopping(row)}
        onCreditLimit={(row) => setLimitRow(row)}
        onOpeningBalance={(row) => setOpeningRow(row)}
        onCancelOpeningBalance={(row) => setCancelling(row)}
        onCollect={(row) => setCollectRow(row)}
        onAdjust={(row) => {
          void openingBalance(row.id).then((entry) => {
            setOpeningAmount(entry?.amount ?? null);
            setAdjustRow(row);
          });
        }}
        onHistory={(row) => setHistoryRow(row)}
        onForgive={isOwner ? (row) => setForgiveRow(row) : null}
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

      <StopCustomerDialog
        row={stopping}
        onClose={() => setStopping(null)}
        onConfirm={(row) => {
          void run(
            `toggle-${row.id}`,
            () => setCustomerActive(row.id, !row.active),
            row.active ? t('customerStoppedToast') : t('customerResumedToast'),
          );
        }}
      />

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

      <CancelOpeningDialog
        row={cancelling}
        onClose={() => setCancelling(null)}
        onConfirm={(row) => {
          const target = cancelTargets.find((item) => item.customerId === row.id);
          if (!target) return;
          void run(
            `opening-cancel-${row.id}`,
            () => cancelOpeningBalance(target),
            t('openingCancelQueued'),
          );
        }}
      />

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
