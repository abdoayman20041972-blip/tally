/**
 * لوحة الإقرار (المرحلة 6، بند 2): «ختامي الشهر اللي قبله = صفر».
 *
 * للمالك بس، ولسه شهر سابق، ومرفوضة لو الشهر اللي قبله له جرد معتمد — لأن
 * ختاميه الحقيقي معروف. الشاشة بتخفي الزرار في الحالة دي، والسيرفر بيرفض برضه.
 *
 * شهر الإقرار بيتبع شهر شاشة الجرد: تغيير شهر الشاشة بيعيد ضبطه على الشهر اللي
 * قبله، وحقل فاضي (المستخدم مسح الشهر) ما بيكسرش الشاشة.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import {
  liveAckForMonth,
  pickCountForMonth,
  previousMonth,
  type AckRow,
  type CountRow,
} from '../../domain/stock';
import { MONTH_SHAPE } from '../../data/ops/limits';
import type { ReportsSource } from './reports-source';

export function AckPanel({
  source,
  month,
  counts,
  acks,
  today,
  onDone,
}: {
  source: ReportsSource;
  month: string;
  counts: CountRow[];
  acks: AckRow[];
  today: string;
  onDone: () => void;
}) {
  const [ackMonth, setAckMonth] = useState(() => safePrevious(month));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // شهر الشاشة بيتغيّر (أو بيرجع لشهر صالح) → شهر الإقرار يتبعه.
  useEffect(() => {
    setAckMonth(safePrevious(month));
  }, [month]);

  const valid = MONTH_SHAPE.test(ackMonth);
  const blockedByCount = valid && pickCountForMonth(counts, previousMonth(ackMonth)) !== null;
  const notPast = !valid || ackMonth >= today.slice(0, 7);
  const existing = valid ? liveAckForMonth(acks, ackMonth) : null;

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await source.ack(ackMonth, existing?.id ?? null);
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
      {!valid ? <p className="banner banner--warning">{t('ackMonthMissing')}</p> : null}
      {blockedByCount ? <p className="banner banner--warning">{t('ackBlocked')}</p> : null}
      {existing ? <p className="muted">{t('ackExisting')}</p> : null}
      <Button onClick={() => void submit()} loading={busy} disabled={blockedByCount || notPast}>
        {existing ? t('ackCorrect') : t('ackButton')}
      </Button>
      {error ? (
        <p className="banner banner--danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** الشهر اللي قبل شهر الشاشة، أو سلسلة فاضية لو الشهر نفسه مش صالح. */
function safePrevious(month: string): string {
  return MONTH_SHAPE.test(month) ? previousMonth(month) : '';
}
