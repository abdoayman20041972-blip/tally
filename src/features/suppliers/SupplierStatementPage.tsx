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
import { Confirm } from '../../ui/Confirm';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import { usePermissions } from '../permissions/usePermissions';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId } from '../../data/repos/op-log';
import {
  adjustSupplierDebt,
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

const REASON_KEYS: Record<string, keyof Messages> = {
  purchase_credit: 'ledgerReasonPurchaseCredit',
  purchase_adjust: 'ledgerReasonPurchaseAdjust',
  purchase_void: 'ledgerReasonPurchaseVoid',
  payment: 'ledgerReasonPayment',
  refund: 'ledgerReasonRefund',
  supplier_refund: 'ledgerReasonSupplierRefund',
  adjust: 'ledgerReasonAdjust',
  opening_balance: 'ledgerReasonOpening',
};

export function SupplierStatementPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const permissions = usePermissions();
  const canManage = permissions.can('manage_suppliers_purchases');
  const isOwner = permissions.role === 'owner';
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [supplier, setSupplier] = useState<SupplierRow | null>(null);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<'purchase' | 'payment' | 'opening' | 'adjust' | null>(null);
  const [voidingPurchase, setVoidingPurchase] = useState<PurchaseRow | null>(null);
  const [voidingPayment, setVoidingPayment] = useState<PaymentRow | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  const load = useCallback(async () => {
    if (!supplierId) return;
    try {
      const shopId = await currentShopId();
      if (!shopId) {
        setStatus('ready');
        return;
      }
      const [suppliers, rows, purchaseRows, paymentRows] = await Promise.all([
        listSuppliers(shopId),
        listLedger(shopId, supplierId),
        listPurchases(shopId, supplierId),
        listPayments(shopId, supplierId),
      ]);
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

      <section className="card">
        <h2 className="card__title">{t('statementLedger')}</h2>
        {ledger.length === 0 ? (
          <p className="muted">{t('statementEmpty')}</p>
        ) : (
          <ul className="list">
            {ledger.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  <span>{t(REASON_KEYS[row.reason] ?? 'ledgerReasonAdjust')}</span>
                  <span className="muted">{row.businessDate}</span>
                  {row.reasonText ? <span className="muted">{row.reasonText}</span> : null}
                </div>
                <MoneyText piastres={row.amount} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">{t('statementPurchases')}</h2>
        {purchases.length === 0 ? (
          <p className="muted">{t('statementEmpty')}</p>
        ) : (
          <ul className="list">
            {purchases.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  <span>{row.businessDate}</span>
                  {row.status === 'void' ? (
                    <span className="chip">{t('purchaseVoided')}</span>
                  ) : null}
                  <span className="muted">
                    {t('purchasePaid')}: <MoneyText piastres={row.paid} />
                  </span>
                </div>
                <MoneyText piastres={row.total} strong />
                {canManage && row.status === 'final' ? (
                  <Button variant="ghost" onClick={() => setVoidingPurchase(row)}>
                    {t('statementVoidPurchase')}
                  </Button>
                ) : null}
                {voidingPurchase?.id === row.id ? (
                  <div className="inline-panel" role="group">
                    <p className="inline-panel__text">{t('voidPurchaseBody')}</p>
                    <div className="inline-panel__actions">
                      <Button
                        variant="danger"
                        loading={busy}
                        onClick={() => void run(() => voidPurchase(row.id, row.rev, 'refund'))}
                      >
                        {t('voidPurchaseRefund')}
                      </Button>
                      <Button
                        loading={busy}
                        onClick={() => void run(() => voidPurchase(row.id, row.rev, 'credit'))}
                      >
                        {t('voidPurchaseCredit')}
                      </Button>
                      <Button variant="ghost" onClick={() => setVoidingPurchase(null)}>
                        {t('suppliersCancel')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="card__title">{t('statementPayments')}</h2>
        {payments.length === 0 ? (
          <p className="muted">{t('statementEmpty')}</p>
        ) : (
          <ul className="list">
            {payments.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  <span>{t(REASON_KEYS[row.kind] ?? 'ledgerReasonPayment')}</span>
                  <span className="muted">{row.businessDate}</span>
                </div>
                <MoneyText piastres={row.direction === 'out' ? row.amount : -row.amount} />
                {canManage ? (
                  <Button variant="ghost" onClick={() => setVoidingPayment(row)}>
                    {t('paymentVoid')}
                  </Button>
                ) : null}
                {voidingPayment?.id === row.id ? (
                  <Confirm
                    confirmLabel={t('paymentVoidConfirm')}
                    cancelLabel={t('suppliersCancel')}
                    busy={busy}
                    onConfirm={() => void run(() => voidSupplierPayment(row.id, row.rev))}
                    onCancel={() => setVoidingPayment(null)}
                  >
                    {t('paymentVoidBody')}
                  </Confirm>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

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
