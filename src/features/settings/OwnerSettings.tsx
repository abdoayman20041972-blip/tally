/**
 * «إعدادات المالك» (طلب المستخدم، 1 يناير 2027): الصلاحيات، الحسابات، وأي
 * إضافة أو إدارة للمحل، وسجل الأخطاء، والنسخ الاحتياطي وبيانات الجهاز.
 * الشاشة ما بترسمش القسم ده أصلًا لغير المالك.
 */
import { Link } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { DeviceDataCard } from './DeviceDataCard';
import { ErrorLogCard } from './ErrorLogCard';
import { LastBackupCard } from './LastBackupCard';
import { UndoWindowCard } from './UndoWindowCard';

interface LinkCard {
  to: string;
  titleKey: 'settingsPermissions' | 'settingsAccounts' | 'navAbout';
  hintKey: 'settingsPermissionsHint' | 'settingsAccountsHint' | 'aboutIntro';
}

const LINKS: LinkCard[] = [
  { to: '/permissions', titleKey: 'settingsPermissions', hintKey: 'settingsPermissionsHint' },
  { to: '/cashiers', titleKey: 'settingsAccounts', hintKey: 'settingsAccountsHint' },
  { to: '/about', titleKey: 'navAbout', hintKey: 'aboutIntro' },
];

export function OwnerSettings() {
  return (
    <section
      className="settings__panel"
      id="settings-panel-owner"
      role="tabpanel"
      aria-labelledby="settings-tab-owner"
    >
      <p className="settings__intro">{t('settingsOwnerIntro')}</p>

      <div className="settings__grid">
        {LINKS.map((link) => (
          <Link className="card settings__link-card" key={link.to} to={link.to}>
            <span className="settings__link-title">{t(link.titleKey)}</span>
            <span className="settings__link-hint">{t(link.hintKey)}</span>
          </Link>
        ))}
      </div>

      <ErrorLogCard />

      {/* مهلة تراجع الكاشير (المرحلة 4): حاكمة على سلوك الكاشير، فبتوصل كل
          الأجهزة بالمزامنة. */}
      <UndoWindowCard />

      {/* 7ب (بند 5): آخر نسخة احتياطية — المالك بس، والقراءة بسياسة 0082. */}
      <LastBackupCard />

      {/* بيانات الجهاز: المسح القسري وإعادة التحميل. */}
      <DeviceDataCard />
    </section>
  );
}
