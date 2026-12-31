/**
 * كشف العميل (بند 8 و6): كل قيد بنوعه ومرجعه ورصيده التراكمي، وإلغاء التحصيل
 * من القيد نفسه.
 *
 * الكاشير بيشوف آخر نسخة بس، و«full_edit_history» تفتح له تاريخ فواتيره هو —
 * الحسم على السيرفر في سياسة `entity_revisions` (0078).
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { customerLedgerRows, customerBalance, type LedgerRow } from '../../data/repos/sales';
import { currentUserId } from '../../app/auth-operations';
import { ledgerReasonText } from './customer-text';
import { VoidCollectionDialog } from '../sale/VoidCollectionDialog';

export interface CustomerHistoryProps {
  customerId: string;
  deviceCode: string | null;
  canVoidCollection: boolean;
  /** (م-19) المالك بيلغي تحصيل أي حد؛ الكاشير تحصيله هو بس. */
  isOwner: boolean;
}

interface Row extends LedgerRow {
  running: number;
}

export function CustomerHistory({
  customerId,
  deviceCode,
  canVoidCollection,
  isOwner,
}: CustomerHistoryProps) {
  const [userId, setUserId] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [balance, setBalance] = useState(0);
  const [target, setTarget] = useState<LedgerRow | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    void currentUserId().then(setUserId);
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const list = await customerLedgerRows(customerId);
      const total = await customerBalance(customerId);
      if (!alive) return;
      let running = 0;
      setRows(
        list.map((row) => {
          running += Number(row.amount);
          return { ...row, running };
        }),
      );
      setBalance(total);
    })();
    return () => {
      alive = false;
    };
  }, [customerId, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);

  if (rows === null) return <Loading rows={3} />;

  // الأصلي اللي ليه صف عكس: زر إلغاء التحصيل يختفي بعد الإلغاء وبعد المزامنة.
  const reversedIds = new Set(
    rows.map((row) => row.reversed_ref_id).filter((id): id is string => typeof id === 'string'),
  );

  return (
    <section className="card">
      <h2 className="card__title">{t('customerHistoryTitle')}</h2>
      <p>
        {t('customerHistoryBalance')}: <MoneyText piastres={balance} strong />
      </p>
      {rows.length === 0 ? <EmptyState title={t('customerHistoryEmpty')} /> : null}
      <ul className="history">
        {rows.map((row) => {
          // السيرفر بيكتب `reversed_ref_id` على صف العكس الجديد مش على الأصلي،
          // فالشرط القديم كان بيسيب زر الإلغاء ظاهر بعد الإلغاء وبعد المزامنة
          // (مراجعة ميوز، عالي-17).
          const canVoid =
            canVoidCollection &&
            row.reason === 'collection' &&
            row.reversed_ref_id === null &&
            !reversedIds.has(row.id) &&
            // (م-19) زر إلغاء التحصيل كان بيظهر للكاشير على تحصيلات غيره،
            // والسيرفر يرفضه `not_collection_owner`.
            // (ميوز جولة 15) userId بيبدأ null؛ `null === null` كانت بتخلي زر
            // الإلغاء يظهر لقيد قديم created_by بتاعه null.
            (isOwner || (userId !== null && row.created_by === userId));
          return (
            <li key={row.id} className="history__row">
              <span className="history__action">{ledgerReasonText(row.reason)}</span>
              <span className="history__time">{row.business_date}</span>
              <MoneyText piastres={Number(row.amount)} />
              <span className="history__running">
                <MoneyText piastres={row.running} />
              </span>
              {/* مدخل شاشة التعديل: من قيد الفاتورة في كشف العميل، لأن قايمة
                  المبيعات ملك المرحلة 3 ومفيش لينك منها في الفرع ده
                  (مراجعة ميوز، جولة 2 عالي-1). */}
              {row.ref_id && row.reason === 'sale_credit' ? (
                <Link className="history__edit" to={`/invoices/${row.ref_id}/edit`}>
                  {t('editTitle')}
                </Link>
              ) : null}
              {canVoid ? (
                <Button variant="danger" onClick={() => setTarget(row)}>
                  {t('voidCollectionTitle')}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {target ? (
        <VoidCollectionDialog
          entryId={target.id}
          amount={Number(target.amount)}
          deviceCode={deviceCode}
          open
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            reload();
          }}
        />
      ) : null}
    </section>
  );
}
