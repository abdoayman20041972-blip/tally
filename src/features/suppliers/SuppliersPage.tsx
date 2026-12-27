/**
 * شاشة الموردين (بند 6): القايمة بالمستحق، الإضافة والتعديل، والإيقاف.
 * الرصيد من دفتر المورد (Σ amount)، وصافي المدفوع من صفوف النقد.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import { ScreenGate } from '../permissions/ScreenGate';
import { rejectionText } from '../../ui/rejection-text';
import {
  balanceState,
  sortSuppliers,
  type SupplierRow,
  type SupplierSort,
} from '../../domain/suppliers';
import { createSupplier, setSupplierActive, updateSupplier } from '../../data/repos/suppliers';
import { useSuppliers } from './useSuppliers';
import { SupplierForm, type SupplierFormValues } from './SupplierForm';

/** مفتاح نص حالة الرصيد — الشاشة بتعرض «علينا» أو «لينا عنده» أو «مسدد». */
function balanceLabelKey(state: 'due' | 'credit' | 'settled'): keyof Messages {
  if (state === 'due') return 'suppliersBalanceDue';
  if (state === 'credit') return 'suppliersBalanceCredit';
  return 'suppliersBalanceSettled';
}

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
        <section className="card">
          <ul className="list">
            {sorted.map((row) => {
              const state = balanceState(row.balance);
              return (
                <li className="list__row list__row--wrap" key={row.id}>
                  <div className="list__body">
                    <Link className="link" to={`/suppliers/${row.id}`}>
                      {row.name}
                    </Link>
                    {row.active ? null : <span className="chip">{t('suppliersInactive')}</span>}
                    <div className="customers__tags">
                      <MoneyText piastres={row.balance} suffix={t(balanceLabelKey(state))} />
                      <span className="muted">
                        {t('suppliersPaidNet')}: <MoneyText piastres={row.paidNet} />
                      </span>
                    </div>
                  </div>
                  <div className="row">
                    <Link className="link" to={`/suppliers/${row.id}`}>
                      {t('suppliersStatement')}
                    </Link>
                    {canManage ? (
                      <>
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditing(row);
                            setFormOpen(true);
                          }}
                        >
                          {t('suppliersEdit')}
                        </Button>
                        <Button variant="ghost" onClick={() => setConfirming(row)}>
                          {row.active ? t('suppliersDeactivate') : t('suppliersActivate')}
                        </Button>
                      </>
                    ) : null}
                  </div>
                  {confirming?.id === row.id ? (
                    <Confirm
                      confirmLabel={
                        row.active ? t('supplierDeactivateConfirm') : t('suppliersActivate')
                      }
                      cancelLabel={t('suppliersCancel')}
                      busy={busy}
                      onConfirm={() => void toggle(row)}
                      onCancel={() => setConfirming(null)}
                    >
                      {row.active ? t('supplierDeactivateBody') : t('supplierResumeBody')}
                    </Confirm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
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
