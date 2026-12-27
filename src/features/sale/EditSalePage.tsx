/**
 * شاشة تعديل الفاتورة (بند 5): شريط «وضع التعديل»، سطور قابلة للتعديل والشيل
 * مع رجوع، وحوار قبل/بعد قبل الحفظ.
 *
 * الشاشة بتقرا من قاعدة الجهاز (repo)، وبتحفظ من البوابة (`submitOp`) — يعني
 * التعديل بيتكتب محليًا في معاملة واحدة وبيترفع بعدين، والحقل بيتقفل لو فيه
 * عملية معلقة على الفاتورة (بند 2).
 */
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { showToast } from '../../ui/toast-store';
import { ar, t, type Messages } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { canEdit, surplusFor } from '../../domain/edit';
import { customerBalance } from '../../data/repos/sales';
import { currentShopId } from '../../data/repos/op-log';
import { listCustomers } from '../../data/repos/customers';
import type { CustomerRow } from '../../domain/customers';
import { listProducts, type ProductRow } from '../../data/repos/products';
import { Select } from '../../ui/Select';
import { readUndoMinutes } from '../../data/repos/undo-window';
import { permissionLabelKey } from '../owner/permission-text';
import { usePermissions } from '../permissions/usePermissions';
import { EditLinesCard } from './EditLinesCard';
import { EditSummaryDialog } from './EditSummaryDialog';
import { SaleHistory } from './SaleHistory';
import { VoidSaleDialog } from './VoidSaleDialog';
import { useEditSale } from './useEditSale';

/**
 * كود الرفض بيوصل من السيرفر بصيغة snake_case (`past_window`)، والمفاتيح في
 * الترجمة CamelCase (`rejectPastWindow`). الدالة دي بتعمل التحويل وبترجع
 * مفتاحًا موجودًا فعلًا، وإلا رسالة عامة بدل تنبيه فاضي.
 */
function rejectKey(problem: string): keyof Messages {
  const camel = problem
    .split('_')
    .filter(Boolean)
    .map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join('');
  const key = `reject${camel.charAt(0).toUpperCase()}${camel.slice(1)}` as keyof Messages;
  return (key in ar ? key : 'editUnknownError') as keyof Messages;
}

export function EditSalePage() {
  const params = useParams<{ id: string }>();
  const permissions = usePermissions();
  const [undoMinutes, setUndoMinutes] = useState(1440);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [balance, setBalance] = useState(0);

  useEffect(() => {
    void readUndoMinutes().then(setUndoMinutes);
  }, []);

  // العملاء والأصناف للاختيار: تغيير العميل (بند 1) وإضافة سطر (بند 5) كانوا في
  // العقد من غير واجهة، فالشاشتين ما كانوا بيوصلوا للسيرفر خالص.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const shopId = await currentShopId();
      if (!shopId) return;
      const [people, items] = await Promise.all([listCustomers(shopId), listProducts(shopId)]);
      if (!alive) return;
      // (م-18) العملاء كلهم، مش النشطين بس: العميل الحالي الموقوف كان بيختفي
      // من اختياره هو. السيرفر بيقبل أي عميل في المحل (0076).
      setCustomers(people);
      setProducts(items.filter((item) => item.active !== false));
    })();
    return () => {
      alive = false;
    };
  }, []);

  const edit = useEditSale({
    saleId: params.id ?? '',
    role: permissions.role,
    allowed: permissions.can,
    undoMinutes,
  });

  useEffect(() => {
    void customerBalance(edit.customerId).then(setBalance);
  }, [edit.customerId, edit.status]);

  // رصيد العميل القديم: فائض تغيير العميل بيتحسب عليه هو (جولة 2 عالي-11).
  const [oldBalance, setOldBalance] = useState(0);
  const originalCustomerId = edit.sale?.sale.customer_id ?? null;
  useEffect(() => {
    if (!originalCustomerId) {
      setOldBalance(0);
      return;
    }
    void customerBalance(originalCustomerId).then(setOldBalance);
  }, [originalCustomerId, edit.status]);

  if (permissions.status === 'loading' || edit.status === 'loading') return <Loading rows={3} />;
  if (edit.status === 'failed') {
    return <ErrorState title={t('editLoadFailed')} onRetry={edit.reload} />;
  }
  if (edit.status === 'missing' || !edit.sale) {
    return <EmptyState title={t('editNotFound')} />;
  }

  const windowState = canEdit({
    role: permissions.role,
    anchorAt: edit.sale.sale.finalized_at,
    performedAt: new Date().toISOString(),
    receivedAt: new Date().toISOString(),
    undoMinutes,
  });
  // الفاتورة الملغية: مفيش تعديل ولا إلغاء تاني عليها، والشاشة تقول كده بدل ما
  // تفتح الحقول وزر الإلغاء عليها (مراجعة ميوز، جولة 4 عالي-6).
  const saleVoid = edit.sale.sale.status === 'void';
  const locked = saleVoid || edit.pending || edit.reviewPending || windowState === 'past_window';
  const creditAfter = parseMoneyInput(edit.creditText);
  const customerChanged = edit.customerId !== originalCustomerId;
  const balanceAfter = customerChanged
    ? oldBalance - edit.sale.sale.on_credit
    : balance + (creditAfter.ok ? creditAfter.piastres : 0) - edit.sale.sale.on_credit;
  // نفس رقم الفائض اللي الحوار بيعرضه — الحمولة بتتبني عليه (settleWire).
  const surplus = surplusFor(balanceAfter);

  async function confirmSave() {
    const result = await edit.save(surplus);
    setSummaryOpen(false);
    if (result.ok) {
      showToast(t('editSaved'), { tone: 'success' });
      return;
    }
    const problem = result.problem ?? 'unknown';
    showToast(t(rejectKey(problem)), { tone: 'danger' });
  }

  return (
    <div className="page">
      <section className="card card--edit">
        <h1 className="card__title">{t('editTitle')}</h1>
        <p className="banner banner--warning">
          {t('editBanner', { receipt: edit.sale.sale.receipt_no })}
        </p>
        {edit.reviewPending ? <Banner tone="warning">{t('editReviewBanner')}</Banner> : null}
        {edit.pending ? <Banner tone="warning">{t('editPendingBanner')}</Banner> : null}
        {windowState === 'past_window' ? (
          <Banner tone="danger">{t('editPastWindow')}</Banner>
        ) : null}
        {saleVoid ? <Banner tone="danger">{t('editSaleVoided')}</Banner> : null}
        {/* (م-18) زر الإلغاء ما يظهرش على فاتورة مستنية مراجعة أو بره المهلة:
            الضغط عليه كان بيرجع pending_exists/past_window خام. */}
        {permissions.can('void_sale') &&
        !edit.pending &&
        !edit.reviewPending &&
        !saleVoid &&
        windowState !== 'past_window' ? (
          <Button variant="danger" onClick={() => setVoidOpen(true)}>
            {t('editVoidSale')}
          </Button>
        ) : null}
      </section>

      <section className="card">
        <Select
          label={t('editCustomer')}
          value={edit.customerId ?? ''}
          onChange={(value) => edit.update({ customerId: value === '' ? null : value })}
          disabled={locked}
          // (م-18) «بدون عميل» ظاهر دايمًا، والعميل الحالي بيظهر حتى لو موقوف:
          // القايمة بتتفلتر على النشط، فكان العميل الحالي يختفي من اختياره.
          options={[
            { value: '', label: t('editNoCustomer') },
            // (ميوز جولة 15) الموقوف يظهر بس لو هو العميل الحالي؛ الإصلاح الأول
            // فتح اختيار أي عميل موقوف، وده بيسمح بنقل آجل لعميل موقوف.
            ...customers
              .filter((person) => person.active !== false || person.id === edit.customerId)
              .map((person) => ({ value: person.id, label: person.name })),
          ]}
        />
      </section>

      <EditLinesCard
        lines={edit.lines}
        products={products}
        locked={locked}
        lineTotalOf={edit.lineTotalOf}
        onSetLine={edit.setLine}
        onAddLine={edit.addLine}
      />

      <section className="card">
        <div className="row">
          <Field
            label={t('editSummaryCash')}
            value={edit.paidText}
            numeric
            disabled={locked}
            onChange={(value) => edit.update({ paidText: value })}
          />
          <Field
            label={t('editSummaryCredit')}
            value={edit.creditText}
            numeric
            disabled={locked}
            onChange={(value) => edit.update({ creditText: value })}
          />
        </div>
        <p className="muted">
          <MoneyText piastres={edit.linesTotal} />
        </p>
        <div className="row">
          <Button
            onClick={() => setSummaryOpen(true)}
            disabled={!edit.canSave || locked}
            loading={edit.busy}
          >
            {t('editSave')}
          </Button>
          <Button variant="ghost" onClick={() => history.back()}>
            {t('editCancel')}
          </Button>
        </div>
        {edit.missing.length > 0 ? (
          <p className="muted">
            {/* (م-18) أسماء عربية بدل مفاتيح إنجليزية خام. */}
            {t('editLocked')}: {edit.missing.map((key) => t(permissionLabelKey(key))).join('، ')}
          </p>
        ) : null}
      </section>

      {/* تاريخ الفاتورة بيقرا `entity_revisions`، وده مش بينزل على جهاز
          الكاشير (DEBT.md) — القسم بيظهر للمالك بس. */}
      {permissions.role === 'owner' ? (
        <section className="card">
          <h2 className="card__title">{t('saleHistoryTitle')}</h2>
          <SaleHistory saleId={edit.sale.sale.id} />
        </section>
      ) : null}

      <VoidSaleDialog
        saleId={edit.sale.sale.id}
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        onDone={() => {
          setVoidOpen(false);
          showToast(t('voidDone'), { tone: 'success' });
          edit.reload();
        }}
        canRefund={permissions.role === 'owner'}
      />

      <EditSummaryDialog
        open={summaryOpen}
        diff={edit.diff}
        balanceAfter={balanceAfter}
        settle={edit.settle}
        refundText={edit.refundText}
        onSettle={(settle) => edit.update({ settle })}
        onRefundText={(value) => edit.update({ refundText: value })}
        onConfirm={() => void confirmSave()}
        onClose={() => setSummaryOpen(false)}
        busy={edit.busy}
        canRefund={permissions.role === 'owner'}
      />
    </div>
  );
}
