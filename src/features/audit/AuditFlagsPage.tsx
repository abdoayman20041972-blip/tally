/**
 * «ملغية ومعدلة» (بند 8): أربع تابات، كل واحدة بتقرا عمود حدث بعلمه ووقته
 * ومنفذه — ملغية ← sales.status/voided_at، معدلة ← entity_revisions action='edit'،
 * سعر متغير ← sale_lines.price_overridden_at، عدّت الحد ← sales.over_limit_at.
 * مفيش «حالة حالية بتاريخ مشتق».
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Chip } from '../../ui/Chip';
import { t } from '../../i18n/ar';
import { PageHead } from '../../ui/PageHead';
import { auditRows, saleIdByReceipt, type AuditRow } from '../../data/repos/sales';
import { currentShopId } from '../../data/repos/op-log';
import { usePermissions } from '../permissions/usePermissions';

const TABS = [
  { id: 'voided', label: 'auditTabVoided' },
  { id: 'edited', label: 'auditTabEdited' },
  { id: 'price_overridden', label: 'auditTabPriceOverridden' },
  { id: 'over_limit', label: 'auditTabOverLimit' },
] as const;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function AuditFlagsPage() {
  const [tab, setTab] = useState<string>('voided');
  const [day, setDay] = useState(today());
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [receipt, setReceipt] = useState('');
  const [receiptProblem, setReceiptProblem] = useState(false);
  const navigate = useNavigate();
  const permissions = usePermissions();
  // تاب «معدلة» بيقرا `entity_revisions`، والاستريم بيشحن الصفوف للمالك بس
  // (قرار المرحلة 2). تاب بيفضل فاضي على جهاز الكاشير أسوأ من تاب مش موجود —
  // التفاصيل والخطوات في DEBT.md.
  const tabs = permissions.role === 'owner' ? TABS : TABS.filter((tab) => tab.id !== 'edited');

  async function openByReceipt() {
    setReceiptProblem(false);
    const shopId = await currentShopId();
    const id = shopId ? await saleIdByReceipt(receipt, shopId) : null;
    if (id) {
      navigate(`/invoices/${id}/edit`);
      return;
    }
    setReceiptProblem(true);
  }

  const load = useCallback(() => {
    setFailed(false);
    void (async () => {
      try {
        const shopId = await currentShopId();
        setRows(shopId ? await auditRows(tab, day, shopId) : []);
      } catch {
        setFailed(true);
      }
    })();
  }, [tab, day]);

  useEffect(load, [load]);

  return (
    <div className="page">
      <PageHead title={t('auditTitle')} />
      <section className="card">
        <div className="row" role="tablist">
          {tabs.map((entry) => (
            <Chip key={entry.id} active={tab === entry.id} onClick={() => setTab(entry.id)}>
              {t(entry.label)}
            </Chip>
          ))}
        </div>
        <Field label={t('auditDate')} value={day} onChange={setDay} />
        <div className="row">
          <Field label={t('auditReceiptNo')} value={receipt} onChange={setReceipt} />
          <Button onClick={openByReceipt}>{t('auditOpenReceipt')}</Button>
        </div>
        {receiptProblem ? <p className="field__error">{t('auditReceiptNotFound')}</p> : null}
      </section>

      {failed ? <ErrorState title={t('auditEmpty')} onRetry={load} /> : null}
      {rows === null && !failed ? <Loading rows={2} /> : null}
      {rows && rows.length === 0 ? <EmptyState title={t('auditEmpty')} /> : null}
      {rows && rows.length > 0 ? (
        <section className="card">
          <ul className="history">
            {rows.map((row) => (
              <li key={`${row.id}-${row.at ?? ''}`} className="history__row">
                <span className="history__action">{row.receipt_no}</span>
                <span className="history__time">{row.at ?? ''}</span>
                <MoneyText piastres={Number(row.total)} />
                {/* شاشة التعديل هي اللي موجودة، مش شاشة عرض فاتورة: الرابط
                    القديم كان ميت (مراجعة ميوز، جولة 4 عالي-6). */}
                <Link className="link" to={`/invoices/${row.id}/edit`}>
                  {t('auditOpen')}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
