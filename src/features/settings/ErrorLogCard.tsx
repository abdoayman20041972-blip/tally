/**
 * كارت «سجل الأخطاء» (طلب المستخدم، 1 يناير 2027): تنزيل ملف واحد فيه القديم
 * والجديد، وكل خطأ بتاريخه وإصدار التطبيق اللي حصل فيه.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { downloadErrorLog } from '../../app/error-log-file';
import { formatDateTime } from '../../infra/version';
import { readLog } from '../../infra/logger';
import { pendingClientErrors } from '../../data/client-errors';

export function ErrorLogCard() {
  const [rows] = useState(() => readLog());
  const [pending] = useState(() => pendingClientErrors());
  const [notice, setNotice] = useState<string | null>(null);

  const newest = rows[0];

  return (
    <section className="card settings__card" data-testid="error-log-card">
      <h2 className="card__title">{t('errorLogTitle')}</h2>
      <p className="muted">{t('errorLogHint')}</p>

      <dl className="settings__facts">
        <div className="settings__fact">
          <dt>{t('errorLogDeviceCount')}</dt>
          <dd className="numeric">{rows.length}</dd>
        </div>
        {newest ? (
          <div className="settings__fact">
            <dt>{t('errorLogLastLabel')}</dt>
            <dd className="numeric">
              {formatDateTime(newest.at)}
              {' · '}
              {newest.version ?? t('logsUntracked')}
            </dd>
          </div>
        ) : null}
        {pending > 0 ? (
          <div className="settings__fact">
            <dt>{t('errorLogPendingLabel')}</dt>
            <dd className="numeric">{pending}</dd>
          </div>
        ) : null}
      </dl>

      <div className="row settings__actions">
        <Button
          onClick={() => {
            const downloaded = downloadErrorLog();
            setNotice(t('errorLogDownloaded', { name: downloaded.fileName }));
          }}
        >
          {t('errorLogDownload')}
        </Button>
        <Link className="btn btn--secondary btn--md" to="/client-errors">
          <span>{t('errorLogAllDevices')}</span>
        </Link>
      </div>
      {notice ? (
        <p className="tag tag--success" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
