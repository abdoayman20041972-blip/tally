/**
 * ورقة السداد وإلغاء التحصيل (المرحلة 3، بند 10).
 *
 * السداد: المبلغ والملاحظة، وتأكيد لو المبلغ أكبر من الدين (الزيادة رصيد دائن).
 * إلغاء التحصيل: بند مستقل بنوعه وصلاحيته — قيد عكسي مربوط بـreversed_ref_id،
 * ونافذة 30 يوم من تاريخ التحصيل نفسه.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { parseMoneyInput } from '../../domain/amount-input';
import type { CustomerRow } from '../../domain/customers';
import { collectDebt, voidCollection } from '../../app/collect-ops';
import { listCollections, type LedgerRow } from '../../data/repos/customer-ledger';
import { errorCodeKey } from '../sale/sale-errors';

export interface CollectSheetProps {
  open: boolean;
  row: CustomerRow | null;
  canCollect: boolean;
  canVoid: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  /**
   * قايمة التحصيلات السابقة. الافتراضي هو القاعدة المحلية، والمعرض البصري
   * بيمرّر بديل ثابت — نفس السلوك في التطبيق بالحرف.
   */
  fetchCollections?: (customerId: string) => Promise<LedgerRow[]>;
}

export function CollectSheet({
  open,
  row,
  canCollect,
  canVoid,
  onClose,
  onDone,
  fetchCollections = listCollections,
}: CollectSheetProps) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [collections, setCollections] = useState<LedgerRow[]>([]);
  const [voiding, setVoiding] = useState<LedgerRow | null>(null);
  const [reason, setReason] = useState('');

  const loadCollections = useCallback(async () => {
    if (!row) return;
    setCollections(await fetchCollections(row.id));
  }, [fetchCollections, row]);

  useEffect(() => {
    if (!open) return;
    setAmount('');
    setNote('');
    setProblem(null);
    setVoiding(null);
    setReason('');
    void loadCollections();
  }, [loadCollections, open]);

  if (!row) return null;

  const parsed = parseMoneyInput(amount);
  const overDebt = parsed.ok && parsed.piastres > Math.max(0, row.balance);

  const submit = async () => {
    if (!parsed.ok) {
      setProblem(t('collectAmount'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await collectDebt({ customerId: row.id, amount: parsed.piastres, note: note.trim() || null });
      onDone(t('collectDone'));
      onClose();
    } catch (error) {
      setProblem(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  };

  const submitVoid = async () => {
    if (!voiding) return;
    if (reason.trim().length < 3) {
      setProblem(t('collectVoidReason'));
      return;
    }
    setBusy(true);
    try {
      await voidCollection({ entryId: voiding.id, reason });
      onDone(t('collectVoidDone'));
      setVoiding(null);
      setReason('');
      await loadCollections();
    } catch (error) {
      // الكود الحقيقي هو اللي بيحدد النص: نافذة الإلغاء سبب واحد بس من أسباب
      // رفض إلغاء التحصيل (مراجعة جيمناي هليوم، عالي-7).
      setProblem(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} title={t('collectTitle')} onClose={onClose}>
      <div className="collect__customer">
        <strong>{row.name}</strong>
        <MoneyText piastres={Math.abs(row.balance)} suffix={row.balance > 0 ? 'عليه' : 'له'} />
      </div>

      {canCollect ? (
        <>
          <Field label={t('collectAmount')} numeric value={amount} onChange={setAmount} />
          <Field label={t('collectNote')} value={note} onChange={setNote} />
          {overDebt ? <p className="collect__warn">{t('collectOver')}</p> : null}
          <Button onClick={() => void submit()} loading={busy} disabled={busy}>
            {t('collectConfirm')}
          </Button>
        </>
      ) : (
        <p className="muted">{t('collectNoPermission')}</p>
      )}

      {problem ? (
        <p className="pay__problem" role="alert">
          {problem}
        </p>
      ) : null}

      {canVoid && collections.length > 0 ? (
        <section className="collect__void">
          <h3>{t('collectVoid')}</h3>
          <ul className="collect__list">
            {collections.map((entry) => (
              <li key={entry.id}>
                <span>
                  <bdi dir="ltr">{entry.business_date}</bdi> ·{' '}
                  <MoneyText piastres={Math.abs(entry.amount)} />
                </span>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setVoiding(entry);
                    setReason('');
                  }}
                >
                  {t('collectVoid')}
                </Button>
              </li>
            ))}
          </ul>
          {voiding ? (
            <div className="collect__void-form">
              <p className="muted">
                {t('collectVoidTitle')}: {formatMoney(Math.abs(voiding.amount))}
              </p>
              <Field label={t('collectVoidReason')} value={reason} onChange={setReason} />
              <Button variant="danger" onClick={() => void submitVoid()} loading={busy}>
                {t('collectVoidConfirm')}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </Sheet>
  );
}
