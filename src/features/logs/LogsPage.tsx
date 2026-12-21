import { useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import { clearLog, exportLog, readLog } from '../../infra/logger';

/** سجل الأخطاء المحلي (خطة 13.2). */
export function LogsPage() {
  const [rows, setRows] = useState(() => readLog());
  const [confirmClear, setConfirmClear] = useState(false);

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('logsTitle')}</h1>
        <div className="row">
          <Button
            variant="secondary"
            onClick={() => {
              const blob = new Blob([exportLog()], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = 'tally-errors.json';
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            {t('logsExport')}
          </Button>
          {confirmClear ? (
            <>
              <Button
                variant="danger"
                onClick={() => {
                  clearLog();
                  setRows([]);
                  setConfirmClear(false);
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
        {rows.length === 0 ? (
          <EmptyState title={t('logsEmpty')} />
        ) : (
          <ul className="list">
            {rows.map((row) => (
              <li className="list__row" key={row.id}>
                <span>
                  <strong>{row.area}</strong> — {row.message}
                </span>
                <span className="muted numeric">{new Date(row.at).toLocaleString('en-GB')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
