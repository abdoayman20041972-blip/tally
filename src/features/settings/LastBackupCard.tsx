/**
 * كارت «آخر نسخة احتياطية» في الإعدادات (خطة المرحلة 7، بند 5).
 *
 * المالك بس (بيدخل من الإعدادات في فرع `owner`)، والقراءة محكومة بسياسة
 * `backup_runs_select_owner` (0082). مفيش بيانات قديمة بتتعرض كأنها حالية:
 * فشل الاستعلام أو غيابه = «مش معروفة دلوقتي».
 */
import { useEffect, useState } from 'react';
import { t } from '../../i18n/ar';
import { backupCardState, backupStamp, type BackupCardState } from '../../domain/backup-card';
import { readLastBackupRun } from '../../data/repos/backup-runs';

type State = { kind: 'loading' } | { kind: 'unknown' } | BackupCardState;

export function LastBackupCard() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    void readLastBackupRun().then((result) => {
      if (!alive) return;
      setState(result.status === 'ok' ? backupCardState(result.row) : { kind: 'unknown' });
    });
    return () => {
      alive = false;
    };
  }, []);
  return <BackupCardView state={state} />;
}

/** الرسم بس — المعرض البصري بيرسمه بحالة جاهزة. */
export function BackupCardView({ state }: { state: State }) {
  return (
    <section className="card">
      <h2 className="card__title">{t('backupCardTitle')}</h2>
      <p className="muted">{t('backupCardIntro')}</p>

      {state.kind === 'loading' ? <p className="muted">{t('backupCardLoading')}</p> : null}

      {state.kind === 'unknown' ? (
        <p className="tag tag--warning" role="status">
          {t('backupCardUnknown')}
        </p>
      ) : null}

      {state.kind === 'success' ? (
        <>
          <p className="tag" role="status">
            {t('backupCardSuccess', { at: backupStamp(state.at) })}
          </p>
          {state.releaseTag ? <p className="muted numeric">{state.releaseTag}</p> : null}
        </>
      ) : null}

      {state.kind === 'failed' ? (
        <>
          <p className="tag tag--warning" role="alert">
            {t('backupCardFailed', { at: backupStamp(state.at) })}
          </p>
          {state.error ? <p className="muted">{state.error}</p> : null}
        </>
      ) : null}
    </section>
  );
}
