/**
 * كشف حساب المورد (بند 6): الدفتر (مصدر الدين) + المشتريات + الدفعات، وكل
 * عمليات المورد من نفس المكان: شراء، دفعة، رصيد افتتاحي، تعديل دين، إلغاء شراء،
 * إلغاء دفعة.
 *
 * الأرقام المعروضة: المستحق = Σ الدفتر، وصافي المدفوع = Σ(out) − Σ(in).
 */
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import { ScreenGate } from '../permissions/ScreenGate';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId, currentUserId } from '../../data/repos/op-log';
import { todayLocal } from '../../domain/dates';
import {
  adjustSupplierDebt,
  editPurchase,
  editSupplierPayment,
  listLedger,
  listPayments,
  listPurchases,
  listSuppliers,
  recordPurchase,
  recordSupplierOpeningBalance,
  recordSupplierPayment,
  voidPurchase,
  voidSupplierPayment,
} from '../../data/repos/suppliers';
import type { LedgerRow, PaymentRow, PurchaseRow, SupplierRow } from '../../domain/suppliers';
import { AmountReasonSheet, PaymentSheet, PurchaseSheet } from './SupplierSheets';
import { SupplierStatementLists } from './SupplierStatementLists';
import { PaymentEditSheet, PurchaseEditSheet } from './SupplierEditSheets';

function SupplierStatementPageInner() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const permissions = usePermissions();
  const canManage = permissions.can('manage_suppliers_purchases');
  const isOwner = permissions.role === 'owner';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [userId, setUserId] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<SupplierRow | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'purchase' | 'payment' | 'opening' | 'adjust' | null>(null);
  const [voidingPurchase, setVoidingPurchase] = useState<PurchaseRow | null>(null);
  const [voidingPayment, setVoidingPayment] = useState<PaymentRow | null>(null);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseRow | null>(null);
  const [editingPayment, setEditingPayment] = useState<PaymentRow | null>(null);

  // تاريخ الجهاز مش UTC: بين منتصف الليل و02:00 القاهرة كان بيسجّل يوم أمس.
  const today = todayLocal();

  const load = useCallback(async () => {
    if (!supplierId) return;
    try {
      const shopId = await currentShopId();
      if (!shopId) {
        setStatus('ready');
        return;
      }
      const [suppliers, rows, purchaseRows, paymentRows, me] = await Promise.all([
        listSuppliers(shopId),
        listLedger(shopId, supplierId),
        listPurchases(shopId, supplierId),
        listPayments(shopId, supplierId),
        currentUserId(),
      ]);
      setUserId(me);
      setSupplier(suppliers.find((row) => row.id === supplierId) ?? null);
      setLedger(rows);
      setPurchases(purchaseRows);
      setPayments(paymentRows);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [supplierId]);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  useEffect(() => watchSyncChanges(() => setAttempt((value) => value + 1)), []);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      setSheet(null);
      setVoidingPurchase(null);
      setVoidingPayment(null);
      reload();
    } finally {
      setBusy(false);
    }
  }

  if (status === 'loading') return <Loading rows={4} />;
  if (status === 'error') return <ErrorState title={t('suppliersLoadFailed')} onRetry={reload} />;
  if (!supplier) {
    return (
      <div className="page">
        <section className="card">
          <EmptyState title={t('suppliersNoMatch')} />
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{supplier.name}</h1>
        <p className="muted">{t('statementIntro')}</p>
        <p className="customers__balance">
          {t('statementBalance')}: <MoneyText piastres={supplier.balance} strong />
        </p>
        <div className="row">
          {canManage ? (
            <>
              <Button onClick={() => setSheet('purchase')}>{t('statementAddPurchase')}</Button>
              <Button variant="ghost" onClick={() => setSheet('payment')}>
                {t('statementAddPayment')}
              </Button>
            </>
          ) : null}
          {isOwner ? (
            <>
              <Button variant="ghost" onClick={() => setSheet('opening')}>
                {t('statementOpeningBalance')}
              </Button>
              <Button variant="ghost" onClick={() => setSheet('adjust')}>
                {t('statementAdjustDebt')}
              </Button>
            </>
          ) : null}
        </div>
      </section>

      <SupplierStatementLists
        ledger={ledger}
        purchases={purchases}
        payments={payments}
        canManage={canManage}
        userId={userId}
        isOwner={isOwner}
        busy={busy}
        voidingPurchase={voidingPurchase}
        voidingPayment={voidingPayment}
        onVoidPurchase={setVoidingPurchase}
        onVoidPayment={setVoidingPayment}
        onVoidPurchaseSettle={(row, settle, reason, refundAmount) =>
          void run(() => voidPurchase(row.id, row.rev, settle, reason, refundAmount))
        }
        onVoidPaymentConfirm={(row, reason) =>
          void run(() => voidSupplierPayment(row.id, row.rev, reason))
        }
        onEditPurchase={setEditingPurchase}
        onEditPayment={setEditingPayment}
      />

      <PurchaseEditSheet
        open={editingPurchase !== null}
        busy={busy}
        row={editingPurchase}
        onClose={() => setEditingPurchase(null)}
        onSave={(input) => {
          const row = editingPurchase;
          if (!row) return;
          void run(async () => {
            await editPurchase(row.id, row.rev, input);
            setEditingPurchase(null);
          });
        }}
      />

      <PaymentEditSheet
        open={editingPayment !== null}
        busy={busy}
        row={editingPayment}
        onClose={() => setEditingPayment(null)}
        onSave={(input) => {
          const row = editingPayment;
          if (!row) return;
          void run(async () => {
            await editSupplierPayment(row.id, row.rev, input.amount, input.reason);
            setEditingPayment(null);
          });
        }}
      />

      <PurchaseSheet
        open={sheet === 'purchase'}
        busy={busy}
        supplierId={supplier.id}
        today={today}
        onClose={() => setSheet(null)}
        onSave={(input) => void run(() => recordPurchase(input))}
      />
      <PaymentSheet
        open={sheet === 'payment'}
        busy={busy}
        supplierId={supplier.id}
        today={today}
        onClose={() => setSheet(null)}
        onSave={(input) => void run(() => recordSupplierPayment(input))}
      />
      <AmountReasonSheet
        open={sheet === 'opening'}
        busy={busy}
        title={t('openingBalanceTitle')}
        body={t('openingBalanceBody')}
        amountLabel={t('paymentAmount')}
        reasonRequired={false}
        onClose={() => setSheet(null)}
        onSave={(input) =>
          void run(() =>
            recordSupplierOpeningBalance({
              supplierId: supplier.id,
              amount: input.amount,
              businessDate: input.date,
              note: input.reason,
            }),
          )
        }
      />
      <AmountReasonSheet
        open={sheet === 'adjust'}
        busy={busy}
        title={t('adjustDebtTitle')}
        body={t('adjustDebtBody')}
        amountLabel={t('paymentAmount')}
        reasonRequired
        onClose={() => setSheet(null)}
        onSave={(input) =>
          void run(() =>
            adjustSupplierDebt({
              supplierId: supplier.id,
              amount: input.amount,
              reason: input.reason ?? '',
              businessDate: input.date,
            }),
          )
        }
      />
    </div>
  );
}

/** كشف الحساب تحت نفس صلاحية الموردين والمشتريات. */
export function SupplierStatementPage() {
  return (
    <ScreenGate permission="manage_suppliers_purchases">
      <SupplierStatementPageInner />
    </ScreenGate>
  );
}
