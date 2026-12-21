import { useEffect, useState } from 'react';
import { getDb } from '../../data/db';
import { t } from '../../i18n/ar';
import { readSyncIssue, type SyncIssue } from '../../data/sync-errors';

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

  useEffect(() => {
    const db = getDb();
    const read = () => {
      const status = db.currentStatus;
      const failure = status?.uploadError ?? status?.downloadError ?? null;
      setDetails({
        connected: Boolean(status?.connected),
        hasSynced: Boolean(status?.hasSynced),
        lastSyncedAt: status?.lastSyncedAt
          ? new Date(status.lastSyncedAt).toLocaleTimeString('en-GB')
          : null,
        error: failure ? String(failure).slice(0, 160) : null,
        issue: readSyncIssue(),
      });
    };
    const dispose = db.registerListener({ statusChanged: () => read() });
    read();
    const timer = window.setInterval(read, 2000);
    return () => {
      dispose();
      window.clearInterval(timer);
    };
  }, []);

  return (
    <section className="card">
      <h2 className="card__title">{t('syncDetails')}</h2>
      <ul className="list">
        <li className="list__row">
          <span>{t('syncOnline')}</span>
          <span className={`tag ${details.connected ? 'tag--success' : 'tag--warning'}`}>
            {details.connected ? t('pocGateAllowed') : t('pocGateBlocked')}
          </span>
        </li>
        <li className="list__row">
          <span>{t('pocHasSynced')}</span>
          <span className={`tag ${details.hasSynced ? 'tag--success' : 'tag--warning'}`}>
            {details.hasSynced ? t('pocGateAllowed') : t('pocGateBlocked')}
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
    </section>
  );
}
