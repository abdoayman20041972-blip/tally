/**
 * أقسام كشف حساب المورد (بند 6): الدفتر، المشتريات، والدفعات.
 * مفصولة عن الصفحة عشان الصفحة تفضل تحت 300 سطر (قاعدة الريبو).
 */
import { Button } from '../../ui/Button';
import { VoidReasonSheet } from './VoidReasonSheet';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import {
  canReversePayment,
  type LedgerRow,
  type PaymentRow,
  type PurchaseRow,
} from '../../domain/suppliers';

/**
 * مفاتيح أسباب الدفتر والدفعات. `purchase_refund` (النقد الراجع من إلغاء أو
 * تعديل شراء) و`payment_void` (القيد المقابل لإلغاء دفعة) كانوا ناقصين، فالنقد
 * الراجع كان بيتعرض بملصق «دفعة» (جولة الفحص الخارجي، متوسط-8).
 */
const REASON_KEYS: Record<string, keyof Messages> = {
  purchase_credit: 'ledgerReasonPurchaseCredit',
  purchase_adjust: 'ledgerReasonPurchaseAdjust',
  purchase_void: 'ledgerReasonPurchaseVoid',
  purchase_refund: 'ledgerReasonPurchaseRefund',
  payment: 'ledgerReasonPayment',
  payment_void: 'ledgerReasonPaymentVoid',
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
  /** المستخدم الحالي: الكاشير بيعدّل/يلغي صفوفه هو بس. */
  userId: string | null;
  isOwner: boolean;
  busy: boolean;
  voidingPurchase: PurchaseRow | null;
  voidingPayment: PaymentRow | null;
  onVoidPurchase: (row: PurchaseRow | null) => void;
  onVoidPayment: (row: PaymentRow | null) => void;
  onVoidPurchaseSettle: (
    row: PurchaseRow,
    settle: 'refund' | 'credit',
    reason: string,
    refundAmount?: number,
  ) => void;
  onVoidPaymentConfirm: (row: PaymentRow, reason: string) => void;
  onEditPurchase: (row: PurchaseRow) => void;
  onEditPayment: (row: PaymentRow) => void;
}

export function SupplierStatementLists(props: SupplierStatementListsProps) {
  const {
    ledger,
    purchases,
    payments,
    canManage,
    userId,
    isOwner,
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
                  <span>
                    {t(REASON_KEYS[row.reason] ?? 'ledgerReasonAdjust')} · {row.businessDate}
                  </span>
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
                {/* الأزرار على الدفعات الأصلية بس: صفوف الرجوع (`in`) والدفعات
                    الملغية بيرفضها السيرفر بـ`not_reversible`/`already_voided`،
                    والكاشير ما بيعدّلش صفوف غيره (متوسط-8). */}
                {canManage && canReversePayment(row, userId, isOwner) ? (
                  <>
                    <Button variant="ghost" onClick={() => onEditPayment(row)}>
                      {t('paymentEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => setVoidingPayment(row)}>
                      {t('paymentVoid')}
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <VoidReasonSheet
        open={voidingPurchase !== null}
        busy={busy}
        title={t('statementVoidPurchase')}
        body={
          voidingPurchase && voidingPurchase.paid > 0
            ? t('voidPurchaseBody')
            : t('voidPurchaseNoCash')
        }
        refundAmount={(voidingPurchase?.paid ?? 0) > 0}
        actions={
          (voidingPurchase?.paid ?? 0) > 0
            ? [
                { label: t('voidPurchaseRefund'), settle: 'refund', variant: 'danger' },
                { label: t('voidPurchaseCredit'), settle: 'credit' },
              ]
            : [{ label: t('voidPurchaseCredit'), settle: 'credit' }]
        }
        onClose={() => setVoidingPurchase(null)}
        onConfirm={(reason, settle, refundAmount) => {
          const row = voidingPurchase;
          if (row && settle) onVoidPurchaseSettle(row, settle, reason, refundAmount);
        }}
      />
      <VoidReasonSheet
        open={voidingPayment !== null}
        busy={busy}
        title={t('paymentVoid')}
        body={t('paymentVoidBody')}
        actions={[{ label: t('paymentVoidConfirm'), variant: 'danger' }]}
        onClose={() => setVoidingPayment(null)}
        onConfirm={(reason) => {
          const row = voidingPayment;
          if (row) onVoidPaymentConfirm(row, reason);
        }}
      />
    </>
  );
}
