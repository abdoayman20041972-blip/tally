import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { logError } from '../../infra/logger';
import { readSyncIssue, type SyncIssue } from '../../data/sync-errors';
import { readSyncStatus, watchSyncStatus } from '../../data/repos/sync-status';
import { ignoreFailed, listFailed, retryFailed } from '../../data/repos/failed-uploads';
import type { FailedUpload } from '../../data/failed-uploads';

interface Details {
  connected: boolean;
  hasSynced: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  issue: SyncIssue | null;
}

/** تفاصيل حالة المزامنة — بتخلي نجاح/فشل الـPoC ظاهر مش مخمّن (خطة 7.5). */
export function SyncDetails() {
  const [details, setDetails] = useState<Details>({
    connected: false,
    hasSynced: false,
    lastSyncedAt: null,
    error: null,
    issue: null,
  });
  const [failed, setFailed] = useState<FailedUpload[]>([]);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [confirmIgnore, setConfirmIgnore] = useState<string | null>(null);

  const read = useCallback(() => {
    const status = readSyncStatus();
    setDetails({
      connected: status.connected,
      hasSynced: status.hasSynced,
      lastSyncedAt: status.lastSyncedAt
        ? new Date(status.lastSyncedAt).toLocaleTimeString('en-GB')
        : null,
      error: status.error ? status.error.slice(0, 160) : null,
      issue: readSyncIssue(),
    });
    setFailed(listFailed());
  }, []);

  useEffect(() => {
    const dispose = watchSyncStatus(read);
    read();
    const timer = window.setInterval(read, 2000);
    return () => {
      dispose();
      window.clearInterval(timer);
    };
  }, [read]);

  async function retry(entry: FailedUpload) {
    setRetryError(null);
    try {
      await retryFailed(entry);
    } catch (error) {
      // فشل الإعادة لازم يبان للمستخدم، مش يتسجل في اللوج بس.
      logError('poc.retryUpload', error);
      setRetryError(t('failedRetryError'));
    }
    read();
  }

  function ignore(entry: FailedUpload) {
    ignoreFailed(entry);
    setConfirmIgnore(null);
    read();
  }

  return (
    <section className="card">
      <h2 className="card__title">{t('syncDetails')}</h2>
      <ul className="list">
        <li className="list__row">
          <span>{t('syncOnline')}</span>
          <span className={`tag ${details.connected ? 'tag--success' : 'tag--warning'}`}>
            {details.connected ? t('syncYes') : t('syncNo')}
          </span>
        </li>
        <li className="list__row">
          <span>{t('pocHasSynced')}</span>
          <span className={`tag ${details.hasSynced ? 'tag--success' : 'tag--warning'}`}>
            {details.hasSynced ? t('syncYes') : t('syncNotYet')}
          </span>
        </li>
        <li className="list__row">
          <span>{t('pocLastSync')}</span>
          <span className="numeric">{details.lastSyncedAt ?? '-'}</span>
        </li>
      </ul>
      {details.error ? <p className="field__error">{details.error}</p> : null}
      {details.issue ? (
        <p className="field__error">
          {t('syncIssueTitle')}: {details.issue.message}
        </p>
      ) : null}
      {failed.length > 0 ? (
        <div>
          <p className="field__error">{t('failedUploadsTitle', { count: failed.length })}</p>
          {retryError ? <p className="field__error">{retryError}</p> : null}
          <ul className="list">
            {failed.map((entry) => (
              <li className="list__row" key={entry.key}>
                <span>
                  <strong>{entry.op}</strong> {entry.rowId.slice(0, 8)} — {entry.message}
                </span>
                <span className="row">
                  {confirmIgnore === entry.key ? (
                    <>
                      <Button variant="danger" onClick={() => ignore(entry)}>
                        {t('failedIgnoreConfirm')}
                      </Button>
                      <Button variant="ghost" onClick={() => setConfirmIgnore(null)}>
                        {t('failedIgnoreCancel')}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="secondary" onClick={() => void retry(entry)}>
                        {t('failedRetry')}
                      </Button>
                      <Button variant="ghost" onClick={() => setConfirmIgnore(entry.key)}>
                        {t('failedIgnore')}
                      </Button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
