/**
 * لوحة الإقرار (المرحلة 6، بند 2): «ختامي الشهر اللي قبله = صفر».
 *
 * للمالك بس، ولسه شهر سابق، ومرفوضة لو الشهر اللي قبله له جرد معتمد — لأن
 * ختاميه الحقيقي معروف. الشاشة بتخفي الزرار في الحالة دي، والسيرفر بيرفض برضه.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { pickCountForMonth, previousMonth, type CountRow } from '../../domain/stock';
import type { ReportsSource } from './reports-source';

export function AckPanel({
  source,
  month,
  counts,
  today,
  onDone,
}: {
  source: ReportsSource;
  month: string;
  counts: CountRow[];
  today: string;
  onDone: () => void;
}) {
  const [ackMonth, setAckMonth] = useState(previousMonth(month));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blockedByCount = pickCountForMonth(counts, previousMonth(ackMonth)) !== null;
  const notPast = ackMonth >= today.slice(0, 7);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await source.ack(ackMonth);
      showToast(t('ackDone'));
      onDone();
    } catch (failure) {
      setError(rejectionText(failure instanceof Error ? failure.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h2 className="card__title">{t('ackTitle')}</h2>
      <p className="muted">{t('ackHint')}</p>
      <Field label={t('ackMonth')} type="month" value={ackMonth} onChange={setAckMonth} />
      {blockedByCount ? <p className="banner banner--warning">{t('ackBlocked')}</p> : null}
      <Button onClick={() => void submit()} loading={busy} disabled={blockedByCount || notPast}>
        {t('ackButton')}
      </Button>
      {error ? (
        <p className="banner banner--danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
