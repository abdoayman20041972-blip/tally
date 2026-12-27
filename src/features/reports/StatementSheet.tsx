/**
 * كشف حساب العميل (المرحلة 6، بند 6): رصيد مرحّل، قيود بأنواعها، رصيد تراكمي،
 * فلتر مدة، و«نسخ الكشف». القيود الملغية بتبان هي والعكسية موسومة.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Select } from '../../ui/Select';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { Statement, StatementKind } from '../../domain/statement';
import { monthEnd, monthStart } from '../../domain/stock';
import { currentMonthInCairo, type ReportsSource } from './reports-source';

const KIND_KEYS: Record<StatementKind, Parameters<typeof t>[0]> = {
  opening: 'stmtOpening',
  sale_credit: 'stmtSaleCredit',
  sale_credit_void: 'stmtSaleCreditVoid',
  adjustment: 'stmtAdjustment',
  collection: 'stmtCollection',
  collection_void: 'stmtCollectionVoid',
  forgiveness: 'stmtForgiveness',
  refund: 'stmtRefund',
};

export function StatementSheet({ source }: { source: ReportsSource }) {
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [from, setFrom] = useState(monthStart(currentMonthInCairo()));
  const [to, setTo] = useState(monthEnd(currentMonthInCairo()));
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const badRange = from > to;

  useEffect(() => {
    // فشل قراءة العملاء ما بيكسرش الشاشة، والكشف بيقول إن القايمة ناقصة.
    source.customers().then(setCustomers, () => setCustomers([]));
  }, [source]);

  const load = useCallback(async () => {
    if (!customerId || from > to) {
      setStatement(null);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      setStatement(await source.statement(customerId, from, to));
    } catch {
      setFailed(true);
      setStatement(null);
    } finally {
      setLoading(false);
    }
  }, [source, customerId, from, to]);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async () => {
    if (!statement) return;
    const name = customers.find((row) => row.id === customerId)?.name ?? '';
    const lines = [
      `${t('stmtTitle')} — ${name}`,
      `${from} → ${to}`,
      `${t('stmtOpening')}: ${formatMoney(statement.openingBalance)}`,
      ...statement.lines.map(
        (line) =>
          `${line.businessDate} · ${t(KIND_KEYS[line.kind])} · ${formatMoney(line.amount)} · ${formatMoney(line.balance)}`,
      ),
      `${t('stmtClosing')}: ${formatMoney(statement.closingBalance)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="page">
      <div className="screen-head">
        <h1 className="screen-title">{t('stmtTitle')}</h1>
      </div>
      <div className="card">
        <Select
          label={t('stmtCustomer')}
          value={customerId}
          options={customers.map((row) => ({ value: row.id, label: row.name }))}
          onChange={setCustomerId}
          placeholder={t('selectPlaceholder')}
        />
        <div className="row">
          <Field label={t('reportsFrom')} type="date" value={from} onChange={setFrom} />
          <Field label={t('reportsTo')} type="date" value={to} onChange={setTo} />
        </div>
      </div>
      {badRange ? <p className="banner banner--warning">{t('stmtBadRange')}</p> : null}
      {failed ? <ErrorState title={t('reportsFailed')} onRetry={() => void load()} /> : null}
      {loading ? <Loading rows={3} /> : null}
      {statement && !loading ? (
        <>
          <div className="card">
            <div className="product-row">
              <span>{t('stmtOpening')}</span>
              <MoneyText piastres={statement.openingBalance} />
            </div>
            {statement.lines.length === 0 ? (
              <EmptyState title={t('stmtEmpty')} />
            ) : (
              <div className="product-list">
                {statement.lines.map((line) => (
                  <div className="product-row" key={line.id}>
                    <span>{line.businessDate}</span>
                    <span>
                      {t(KIND_KEYS[line.kind])}
                      {line.voided ? ` · ${t('stmtVoided')}` : ''}
                      {line.reversed ? ` · ${t('stmtReversed')}` : ''}
                    </span>
                    <MoneyText piastres={line.amount} />
                    <MoneyText piastres={line.balance} />
                  </div>
                ))}
              </div>
            )}
            <div className="product-row">
              <strong>{t('stmtClosing')}</strong>
              <MoneyText piastres={statement.closingBalance} strong />
            </div>
          </div>
          <div className="save-bar">
            <Button onClick={() => void copy()}>
              {copied ? t('copyDone') : t('copyStatement')}
            </Button>
          </div>
        </>
      ) : null}
    </section>
  );
}
