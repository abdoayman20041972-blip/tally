/**
 * كشف حساب المورد (بند 6، تبسيط 1 يناير 2027).
 *
 * قبل: تلات كروت مركومة (الدفتر + المشتريات + الدفعات) وكل صف فيه زرارين
 * مكشوفين — الصفحة كانت 1500px على الموبايل وأغلبها أزرار.
 * بعد: تاب واحد ظاهر في المرة، وكل صف فيه فعل واحد («⋮») بيفتح ورقة فيها
 * تعديل/إلغاء. الصفوف نفسها ونفس شروط الأزرار (`canReversePayment` وغيره) —
 * مفيش منطق اتغيّر، ده ترتيب عرض بس.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { VoidReasonSheet } from './VoidReasonSheet';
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

type Tab = 'ledger' | 'purchases' | 'payments';

/** الصف اللي اتفتحت خياراته، أو null والورقة مقفولة. */
type OpenActions = { kind: 'purchase'; row: PurchaseRow } | { kind: 'payment'; row: PaymentRow };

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

  const [tab, setTab] = useState<Tab>('ledger');
  const [open, setOpen] = useState<OpenActions | null>(null);
  const empty = <p className="muted">{t('statementEmpty')}</p>;

  return (
    <>
      <div className="invoices__filters" role="group" aria-label={t('statementTitle')}>
        <Chip active={tab === 'ledger'} onClick={() => setTab('ledger')}>
          {t('statementMovements')} ({ledger.length})
        </Chip>
        <Chip active={tab === 'purchases'} onClick={() => setTab('purchases')}>
          {t('statementPurchases')} ({purchases.length})
        </Chip>
        <Chip active={tab === 'payments'} onClick={() => setTab('payments')}>
          {t('statementPayments')} ({payments.length})
        </Chip>
      </div>

      <section className="card">
        {tab === 'ledger' ? (
          ledger.length === 0 ? (
            empty
          ) : (
            <ul className="list">
              {ledger.map((row) => (
                <li className="list__row" key={row.id}>
                  <div className="list__body">
                    <span className="statement__row-title">
                      {t(REASON_KEYS[row.reason] ?? 'ledgerReasonAdjust')}
                    </span>
                    <span className="muted statement__row-meta">
                      {row.businessDate}
                      {row.reasonText ? ` · ${row.reasonText}` : ''}
                    </span>
                  </div>
                  <MoneyText piastres={row.amount} strong />
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === 'purchases' ? (
          purchases.length === 0 ? (
            empty
          ) : (
            <ul className="list">
              {purchases.map((row) => (
                <li className="list__row" key={row.id}>
                  <div className="list__body">
                    <span className="statement__row-title">
                      {row.status === 'void' ? t('purchaseVoided') : t('statementPurchaseRow')}
                    </span>
                    {/* التاريخ والمدفوع في سطر واحد بفاصل: من غير الفاصل بيلزقوا
                        في بعض في RTL («2026-12-20المدفوع كاش»). */}
                    <span className="muted statement__row-meta">{row.businessDate}</span>
                    {row.paid > 0 ? (
                      <span className="muted statement__row-meta">
                        {t('purchasePaid')}: <MoneyText piastres={row.paid} />
                      </span>
                    ) : null}
                  </div>
                  <div className="statement__row-side">
                    <MoneyText piastres={row.total} strong />
                    {canManage && row.status === 'final' ? (
                      <button
                        type="button"
                        className="statement__row-more"
                        aria-label={t('statementRowOptions')}
                        aria-haspopup="dialog"
                        onClick={() => setOpen({ kind: 'purchase', row })}
                      >
                        <span aria-hidden="true">⋮</span>
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {tab === 'payments' ? (
          payments.length === 0 ? (
            empty
          ) : (
            <ul className="list">
              {payments.map((row) => (
                <li className="list__row" key={row.id}>
                  <div className="list__body">
                    <span className="statement__row-title">
                      {t(REASON_KEYS[row.kind] ?? 'ledgerReasonPayment')}
                    </span>
                    <span className="muted statement__row-meta">{row.businessDate}</span>
                  </div>
                  <div className="statement__row-side">
                    <MoneyText
                      piastres={row.direction === 'out' ? row.amount : -row.amount}
                      strong
                    />
                    {/* الأزرار على الدفعات الأصلية بس: صفوف الرجوع (`in`) والدفعات
                      الملغية بيرفضها السيرفر بـ`not_reversible`/`already_voided`،
                      والكاشير ما بيعدّلش صفوف غيره (متوسط-8). */}
                    {canManage && canReversePayment(row, userId, isOwner) ? (
                      <button
                        type="button"
                        className="statement__row-more"
                        aria-label={t('statementRowOptions')}
                        aria-haspopup="dialog"
                        onClick={() => setOpen({ kind: 'payment', row })}
                      >
                        <span aria-hidden="true">⋮</span>
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </section>

      <Sheet open={open !== null} title={t('statementRowOptions')} onClose={() => setOpen(null)}>
        <section className="actions-sheet__section">
          <Button
            variant="ghost"
            className="actions-sheet__item"
            disabled={busy}
            onClick={() => {
              if (open?.kind === 'purchase') onEditPurchase(open.row);
              if (open?.kind === 'payment') onEditPayment(open.row);
              setOpen(null);
            }}
          >
            {open?.kind === 'payment' ? t('paymentEdit') : t('purchaseEdit')}
          </Button>
          <Button
            variant="danger"
            className="actions-sheet__item"
            disabled={busy}
            onClick={() => {
              if (open?.kind === 'purchase') setVoidingPurchase(open.row);
              if (open?.kind === 'payment') setVoidingPayment(open.row);
              setOpen(null);
            }}
          >
            {open?.kind === 'payment' ? t('paymentVoid') : t('statementVoidPurchase')}
          </Button>
        </section>
      </Sheet>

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
