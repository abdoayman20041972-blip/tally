import { config } from '../../infra/config';
import { t } from '../../i18n/ar';

function Status({ ok }: { ok: boolean }) {
  return (
    <span className={`tag ${ok ? 'tag--success' : 'tag--warning'}`}>
      {ok ? t('envConfigured') : t('envMissing')}
    </span>
  );
}

/** حالة مفاتيح البيئة العامة — بدون أي سر. */
export function EnvPanel() {
  return (
    <section className="card">
      <h2 className="card__title">{t('envTitle')}</h2>
      <ul className="list">
        <li className="list__row">
          <span>{t('envSupabase')}</span>
          <Status ok={Boolean(config.supabaseUrl && config.supabaseAnonKey)} />
        </li>
        <li className="list__row">
          <span>{t('envPowerSync')}</span>
          <Status ok={Boolean(config.powerSyncUrl)} />
        </li>
      </ul>
      <p className="muted">{t('envHint')}</p>
    </section>
  );
}
