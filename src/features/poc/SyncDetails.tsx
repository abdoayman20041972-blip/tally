import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { logError } from '../../infra/logger';
import { readSyncIssue, type SyncIssue } from '../../data/sync-errors';
import {
  readPendingUploadCount,
  readSyncStatus,
  watchSyncStatus,
} from '../../data/repos/sync-status';
import { forceClearDevice } from '../../data/sync';
import { LocalResetCard } from '../sync-status/LocalResetCard';
import { rejectionText } from '../../ui/rejection-text';
import { clearWarning } from './clear-scope';
import {
  ignoreFailed,
  listFailed,
  refileUnlinkedPayment,
  retryFailed,
} from '../../data/repos/failed-uploads';
import { PENDING_PARENT_REASON } from '../../data/ops/pending-parent';
import { POC_TABLE } from '../../data/upload-errors';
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
  const navigate = useNavigate();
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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [confirmForce, setConfirmForce] = useState(false);
  const [refiling, setRefiling] = useState<string | null>(null);
  const [forceError, setForceError] = useState<string | null>(null);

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
    void readPendingUploadCount().then(setPendingCount);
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

  async function copyEntry(entry: FailedUpload): Promise<void> {
    const text = `${entry.op} ${entry.table} ${entry.rowId}\n${rejectionText(entry.message)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(entry.key);
    } catch (error) {
      logError('sync.copyRejected', error);
    }
  }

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

  /**
   * دفعة مستنية شراءها أكتر من 24 ساعة (بند 2): الخطة بتطلب قرار بإيد
   * المستخدم — دفعة غير مربوطة، أو ربط بشراء من كشف المورد.
   */
  async function refile(entry: FailedUpload) {
    // ضغطة تانية أثناء التنفيذ كانت بتكتب دفعة مكررة (جولة موس، عالي-3).
    if (refiling !== null) return;
    setRefiling(entry.key);
    setRetryError(null);
    try {
      const done = await refileUnlinkedPayment(entry.rowId);
      if (done) ignore(entry);
      else setRetryError(t('suppliersSaveFailed'));
    } catch (error) {
      logError('poc.refilePayment', error);
      setRetryError(t('failedRetryError'));
    } finally {
      setRefiling(null);
    }
    read();
  }

  function ignore(entry: FailedUpload) {
    ignoreFailed(entry);
    setConfirmIgnore(null);
    read();
  }

  async function forceClear() {
    setForceError(null);
    try {
      await forceClearDevice();
      window.location.reload();
    } catch (error) {
      logError('poc.forceClear', error);
      setConfirmForce(false);
      setForceError(t('forceClearFailed'));
    }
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
                  <strong>{entry.op}</strong> {entry.rowId.slice(0, 8)} —{' '}
                  {rejectionText(entry.message)}
                  {entry.message === PENDING_PARENT_REASON ? (
                    <span className="muted">{t('pendingParentBody')}</span>
                  ) : null}
                </span>
                <span className="row">
                  {entry.message === PENDING_PARENT_REASON ? (
                    <>
                      <Button
                        variant="secondary"
                        loading={refiling === entry.key}
                        disabled={refiling !== null}
                        onClick={() => void refile(entry)}
                      >
                        {t('pendingParentRefile')}
                      </Button>
                      <Button variant="ghost" onClick={() => navigate('/suppliers')}>
                        {t('pendingParentLink')}
                      </Button>
                    </>
                  ) : null}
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
                      {/* المرفوض نهائيًا (جداول إدارية) مالوش إعادة محاولة — النسخ بدالها
                          (مراجعة هليوم، عالي-11). عمليات المرحلة 2 اللي فشل رفعها
                          (شبكة/حد محاولات) ليها «حاول تاني»: العملية راجعة في
                          pending_ops والـretry بيرجّعها للطابور بمعرّف جديد لو السيرفر
                          كان رفضها (مراجعة هليوم، عالي-7). */}
                      {entry.table === POC_TABLE || entry.op === 'OP' ? (
                        <Button variant="secondary" onClick={() => void retry(entry)}>
                          {t('failedRetry')}
                        </Button>
                      ) : (
                        <Button variant="secondary" onClick={() => void copyEntry(entry)}>
                          {copiedKey === entry.key ? t('failedCopied') : t('failedCopy')}
                        </Button>
                      )}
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
      <div className="row">
        {confirmForce ? (
          <>
            <Button variant="danger" onClick={() => void forceClear()}>
              {t('forceClearConfirm')}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmForce(false)}>
              {t('forceClearCancel')}
            </Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => setConfirmForce(true)}>
            {t('forceClear')}
          </Button>
        )}
        <LocalResetCard />
      </div>
      {confirmForce ? (
        <p className="field__error">
          {clearWarning({ pending: pendingCount, failed: failed.length })}
        </p>
      ) : null}
      {forceError ? <p className="field__error">{forceError}</p> : null}
    </section>
  );
}
