/**
 * أقسام كشف حساب المورد (بند 6): الدفتر، المشتريات، والدفعات.
 * مفصولة عن الصفحة عشان الصفحة تفضل تحت 300 سطر (قاعدة الريبو).
 */
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import type { LedgerRow, PaymentRow, PurchaseRow } from '../../domain/suppliers';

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

export interface SupplierStatementListsProps {
  ledger: LedgerRow[];
  purchases: PurchaseRow[];
  payments: PaymentRow[];
  canManage: boolean;
  busy: boolean;
  voidingPurchase: PurchaseRow | null;
  voidingPayment: PaymentRow | null;
  onVoidPurchase: (row: PurchaseRow | null) => void;
  onVoidPayment: (row: PaymentRow | null) => void;
  onVoidPurchaseSettle: (row: PurchaseRow, settle: 'refund' | 'credit') => void;
  onVoidPaymentConfirm: (row: PaymentRow) => void;
  onEditPurchase: (row: PurchaseRow) => void;
  onEditPayment: (row: PaymentRow) => void;
}

export function SupplierStatementLists(props: SupplierStatementListsProps) {
  const {
    ledger,
    purchases,
    payments,
    canManage,
    busy,
    voidingPurchase,
    voidingPayment,
    onVoidPurchase: setVoidingPurchase,
    onVoidPayment: setVoidingPayment,
    onVoidPurchaseSettle,
    onVoidPaymentConfirm,
    onEditPurchase,
    onEditPayment,
  } = props;

  return (
    <>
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
                  {/* التاريخ والمدفوع في سطر واحد بفاصل: من غير الفاصل بيلزقوا
                      في بعض في RTL («2026-12-20المدفوع كاش»). */}
                  <span>
                    {row.businessDate} · {t('purchasePaid')}: <MoneyText piastres={row.paid} />
                  </span>
                  {row.status === 'void' ? (
                    <span className="chip">{t('purchaseVoided')}</span>
                  ) : null}
                </div>
                <MoneyText piastres={row.total} strong />
                {canManage && row.status === 'final' ? (
                  <>
                    <Button variant="ghost" onClick={() => onEditPurchase(row)}>
                      {t('purchaseEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => setVoidingPurchase(row)}>
                      {t('statementVoidPurchase')}
                    </Button>
                  </>
                ) : null}
                {voidingPurchase?.id === row.id ? (
                  <div className="inline-panel" role="group">
                    <p className="inline-panel__text">{t('voidPurchaseBody')}</p>
                    <div className="inline-panel__actions">
                      <Button
                        variant="danger"
                        loading={busy}
                        onClick={() => onVoidPurchaseSettle(row, 'refund')}
                      >
                        {t('voidPurchaseRefund')}
                      </Button>
                      <Button loading={busy} onClick={() => onVoidPurchaseSettle(row, 'credit')}>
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
                  <span>
                    {row.businessDate} · {t(REASON_KEYS[row.kind] ?? 'ledgerReasonPayment')}
                  </span>
                </div>
                <MoneyText piastres={row.direction === 'out' ? row.amount : -row.amount} />
                {canManage ? (
                  <>
                    <Button variant="ghost" onClick={() => onEditPayment(row)}>
                      {t('paymentEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => setVoidingPayment(row)}>
                      {t('paymentVoid')}
                    </Button>
                  </>
                ) : null}
                {voidingPayment?.id === row.id ? (
                  <Confirm
                    confirmLabel={t('paymentVoidConfirm')}
                    cancelLabel={t('suppliersCancel')}
                    busy={busy}
                    onConfirm={() => onVoidPaymentConfirm(row)}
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
    </>
  );
}
