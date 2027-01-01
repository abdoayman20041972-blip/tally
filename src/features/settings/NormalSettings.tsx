/**
 * «الإعدادات العادية» (طلب المستخدم، 1 يناير 2027): كل ما يخص التشغيل على
 * هذا الجهاز — المظهر، القفل، التحديث، سجل العمليات، والخروج من الحساب.
 * مفيهاش أي إدارة للمحل ولا للحسابات، فبتظهر لكل من دخل.
 */
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import type { PinRole } from '../../domain/pin';
import { AppearanceCard } from './AppearanceCard';
import { PinCard } from './PinCard';
import { SignOutCard } from './SignOutCard';

export interface NormalSettingsProps {
  role: PinRole;
  roleKnown: boolean;
  resetAt: string | null;
  owner: boolean;
}

export function NormalSettings({ role, roleKnown, resetAt, owner }: NormalSettingsProps) {
  return (
    <section
      className="settings__panel"
      id="settings-panel-normal"
      role="tabpanel"
      aria-labelledby="settings-tab-normal"
    >
      <p className="settings__intro">{t('settingsNormalIntro')}</p>

      <AppearanceCard />

      <PinCard role={role} roleKnown={roleKnown} resetAt={resetAt} owner={owner} />

      <section className="card settings__card">
        <h2 className="card__title">{t('settingsRefreshTitle')}</h2>
        <p className="muted">{t('settingsRefreshHint')}</p>
        <div className="row">
          {/* نفس اللي كان السحب-للتحديث بيعمله، بزرار واضح بدل إيماءة مخفية. */}
          <Button variant="secondary" onClick={() => window.location.reload()}>
            {t('refreshAction')}
          </Button>
        </div>
      </section>

      <section className="card settings__card">
        <h2 className="card__title">{t('settingsOperations')}</h2>
        <p className="muted">{t('settingsOperationsHint')}</p>
        <Link className="btn btn--secondary btn--md" to="/operations">
          <span>{t('settingsOperations')}</span>
        </Link>
      </section>

      <SignOutCard />
    </section>
  );
}
