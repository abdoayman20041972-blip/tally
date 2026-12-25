/**
 * كارت «تحديث البيانات» (بند 2 من المرحلة 1): بيصفّر قاعدة الجهاز بعد تغيير المخطط،
 * وبيمنع التصفير لو فيه عمليات لسه ما اترفعتش — بنفس أسلوب المسح القسري:
 * خطوتين، وتحذير بالعدد، ونتيجة متحققة بعد التنفيذ.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { logError } from '../../infra/logger';
import { countPendingUploads, resetLocalDatabase } from '../../data/repos/local-reset';
import { resetCardState, type PendingCount } from '../../domain/local-reset';

export function LocalResetCard() {
  const [pending, setPending] = useState<PendingCount | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [counterLost, setCounterLost] = useState(false);

  useEffect(() => {
    let alive = true;
    void countPendingUploads().then((count) => {
      if (alive) setPending(count);
    });
    return () => {
      alive = false;
    };
  }, []);

  // العدد بيتغير مع الوقت (الطابور بيرفع)، فالمستخدم لازم يقدر يقراه تاني.
  async function refreshCount() {
    setPending(null);
    setPending(await countPendingUploads());
  }

  async function run() {
    setBusy(true);
    setMessage(null);
    try {
      const result = await resetLocalDatabase();
      if (result.status === 'done') {
        setMessage(`${t('localResetDone')} (${result.pendingBefore} → ${result.pendingAfter})`);
        window.setTimeout(() => window.location.reload(), 800);
      } else if (result.status === 'counter_lost') {
        // العداد ضاع: الزرار يتقفل، مفيش تصفير تاني من غير المالك.
        setCounterLost(true);
        setMessage(t('localResetCounterLost'));
      } else if (result.status === 'refused') {
        setMessage(
          result.decision.reason === 'unknown' ? t('localResetUnknown') : t('localResetPending'),
        );
      } else {
        setMessage(`${t('localResetVerifyFailed')} (${result.pendingAfter})`);
      }
    } catch (error) {
      logError('sync.localReset', error);
      setMessage(t('localResetFailed'));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const state = pending === null ? null : resetCardState(pending, counterLost);

  return (
    <div className="panel">
      <h3 className="panel__title">{t('localResetTitle')}</h3>
      <p className="muted">{state ? state.message : t('localResetReading')}</p>
      {confirming ? (
        <div className="row">
          <Button variant="danger" disabled={busy} onClick={() => void run()}>
            {t('localResetConfirm')}
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            {t('localResetCancel')}
          </Button>
        </div>
      ) : (
        <div className="row">
          <Button
            variant="ghost"
            disabled={!state?.canReset || busy}
            onClick={() => setConfirming(true)}
          >
            {t('localResetAction')}
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => void refreshCount()}>
            {t('localResetRefresh')}
          </Button>
        </div>
      )}
      {message ? <p className="muted">{message}</p> : null}
    </div>
  );
}
