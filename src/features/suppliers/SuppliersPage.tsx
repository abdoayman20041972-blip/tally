/**
 * شاشة الموردين (بند 6): القايمة بالمستحق، الإضافة والتعديل، والإيقاف.
 * الرصيد من دفتر المورد (Σ amount)، وصافي المدفوع من صفوف النقد.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import { ScreenGate } from '../permissions/ScreenGate';
import { rejectionText } from '../../ui/rejection-text';
import { sortSuppliers, type SupplierRow, type SupplierSort } from '../../domain/suppliers';
import { createSupplier, setSupplierActive, updateSupplier } from '../../data/repos/suppliers';
import { useSuppliers } from './useSuppliers';
import { SupplierForm, type SupplierFormValues } from './SupplierForm';
import { SuppliersList } from './SuppliersList';

function SuppliersPageInner() {
  const { status, rows, pending, shopId, reload } = useSuppliers();
  const permissions = usePermissions();
  const canManage = permissions.can('manage_suppliers_purchases');
  const [sort, setSort] = useState<SupplierSort>('balance');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SupplierRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<SupplierRow | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const sorted = sortSuppliers(rows, sort);

  async function save(values: SupplierFormValues) {
    if (!shopId) return;
    setBusy(true);
    setProblem(null);
    try {
      if (editing) {
        await updateSupplier(editing.id, editing.rev, values);
      } else {
        await createSupplier({ shopId, ...values });
      }
      setFormOpen(false);
      setEditing(null);
      reload();
    } catch (error) {
      // «اتعدّل من جهاز تاني» كانت بتظهر لأي خطأ، ومنها تليفون طويل أو رفض
      // صلاحية (جولة الفحص الخارجي، منخفض-3).
      setProblem(rejectionText(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }

  async function toggle(row: SupplierRow) {
    setBusy(true);
    try {
      await setSupplierActive(row.id, row.rev, !row.active);
      setConfirming(null);
      reload();
    } catch (error) {
      setProblem(rejectionText(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('suppliersTitle')}</h1>
        <p className="muted">{t('suppliersIntro')}</p>
        <div className="row">
          {canManage ? (
            <Button
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              {t('suppliersAdd')}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={() => setSort(sort === 'balance' ? 'name' : 'balance')}>
            {sort === 'balance' ? t('suppliersSortBalance') : t('suppliersSortName')}
          </Button>
        </div>
        {problem ? (
          <p className="tag tag--warning" role="alert">
            {problem}
          </p>
        ) : null}
      </section>

      {status === 'loading' ? <Loading rows={3} /> : null}
      {status === 'error' ? <ErrorState title={t('suppliersLoadFailed')} onRetry={reload} /> : null}

      {status === 'ready' && sorted.length === 0 && pending.length === 0 ? (
        <section className="card">
          <EmptyState title={t('suppliersEmptyTitle')} hint={t('suppliersEmptyHint')} />
        </section>
      ) : null}

      {pending.length > 0 ? (
        <section className="card">
          <p className="muted">
            {pending.length} {t('suppliersPendingUploadLabel')} — {t('opPendingHint')}
          </p>
        </section>
      ) : null}

      {sorted.length > 0 ? (
        <SuppliersList
          rows={sorted}
          canManage={canManage}
          busy={busy}
          confirmingId={confirming?.id ?? null}
          onEdit={(row) => {
            setEditing(row);
            setFormOpen(true);
          }}
          onConfirm={setConfirming}
          onCancel={() => setConfirming(null)}
          onToggle={(row) => void toggle(row)}
        />
      ) : null}

      <SupplierForm
        open={formOpen}
        row={editing}
        busy={busy}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSave={(values) => void save(values)}
      />
    </div>
  );
}

/** الشاشة محروسة بصلاحية `manage_suppliers_purchases` (زي شاشة الأصناف). */
export function SuppliersPage() {
  return (
    <ScreenGate permission="manage_suppliers_purchases">
      <SuppliersPageInner />
    </ScreenGate>
  );
}
