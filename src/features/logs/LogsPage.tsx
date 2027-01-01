/**
 * سجل الأخطاء المحلي (خطة 13.2، وتعديل 1 يناير 2027): كل صف بتاريخه ووقته
 * وإصدار التطبيق اللي حصل فيه، والتنزيل ملف واحد فيه القديم والجديد.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import { clearLog, readLog } from '../../infra/logger';
import { formatDateTime } from '../../infra/version';
import { downloadErrorLog } from '../../app/error-log-file';

export function LogsPage() {
  const [rows, setRows] = useState(() => readLog());
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('logsTitle')}</h1>
        <p className="muted">{t('errorLogHint')}</p>
        <div className="row settings__actions">
          <Button
            variant="secondary"
            onClick={() =>
              setNotice(t('errorLogDownloaded', { name: downloadErrorLog().fileName }))
            }
          >
            {t('logsDownload')}
          </Button>
          {confirmClear ? (
            <>
              <Button
                variant="danger"
                onClick={() => {
                  clearLog();
                  setRows([]);
                  setConfirmClear(false);
                  setNotice(null);
                }}
              >
                {t('logsClearConfirm')}
              </Button>
              <Button variant="ghost" onClick={() => setConfirmClear(false)}>
                {t('logsClearCancel')}
              </Button>
            </>
          ) : (
            <Button variant="danger" onClick={() => setConfirmClear(true)}>
              {t('logsClear')}
            </Button>
          )}
        </div>
        {notice ? (
          <p className="tag tag--success" role="status">
            {notice}
          </p>
        ) : null}
        {rows.length === 0 ? (
          <EmptyState title={t('logsEmpty')} />
        ) : (
          <>
            <p className="muted">{t('logsCount', { count: rows.length })}</p>
            <ul className="list">
              {rows.map((row) => (
                <li className="list__row logs__row" key={row.id}>
                  <span className="logs__main">
                    <strong>{row.area}</strong> — {row.message}
                  </span>
                  <span className="logs__meta muted numeric">
                    <span>{formatDateTime(row.at)}</span>
                    <span>
                      {row.version
                        ? t('logsVersion', { version: row.version })
                        : t('logsUntracked')}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
