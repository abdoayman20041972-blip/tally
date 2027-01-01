/**
 * «عن التطبيق» (1 يناير 2027): صفحة تعريفية حقيقية بدل لوحة بناء.
 *
 * الاسم والإصدار وتاريخ البناء والروابط والشكر في المقدمة، والتفاصيل التقنية
 * (حالة الإعداد وجدول التباين) مطوية تحت «تفاصيل تقنية» — موجودة للمالك
 * والمطوّر من غير ما تبقى أول حاجة يشوفها المستخدم.
 *
 * للمالك بس (المسار محروس بـRequireOwner)، وموصول من «إعدادات المالك».
 */
import { t } from '../../i18n/ar';
import { APP_VERSION, BUILD_TIME, formatDateTime, versionLabel } from '../../infra/version';
import { PageHead } from '../../ui/PageHead';
import { ContrastPanel } from './ContrastPanel';
import { EnvPanel } from './EnvPanel';
import { InstallCard } from './InstallCard';

const WEB_URL = 'https://tally-eg.pages.dev';

export function AboutBuildPage() {
  return (
    <div className="page about">
      <PageHead title={t('aboutTitle')} />
      <section className="card about__hero">
        <img className="about__logo" src="/icons/icon-192.png" alt="" width={64} height={64} />
        <div className="about__identity">
          <h1 className="about__name">{t('appName')}</h1>
          <p className="about__tagline">{t('tagline')}</p>
          <p className="about__version numeric">{versionLabel()}</p>
        </div>
      </section>

      <section className="card settings__card">
        <p className="about__intro">{t('aboutIntro')}</p>
        <dl className="settings__facts">
          <div className="settings__fact">
            <dt>{t('aboutVersionLabel')}</dt>
            <dd className="numeric">{APP_VERSION}</dd>
          </div>
          <div className="settings__fact">
            <dt>{t('aboutBuildLabel')}</dt>
            <dd className="numeric">
              {BUILD_TIME ? formatDateTime(BUILD_TIME) : t('logsUntracked')}
            </dd>
          </div>
        </dl>
      </section>

      <InstallCard />

      <section className="card settings__card">
        <h2 className="card__title">{t('aboutLinksTitle')}</h2>
        <a className="about__link" href={WEB_URL} target="_blank" rel="noreferrer">
          {t('aboutOpenWeb')}
        </a>
      </section>

      <section className="card settings__card">
        <h2 className="card__title">{t('aboutThanksTitle')}</h2>
        <p className="about__intro">{t('aboutThanks')}</p>
      </section>

      <details className="about__tech">
        <summary className="about__tech-summary">{t('aboutTechnicalTitle')}</summary>
        <p className="muted">{t('aboutTechnicalHint')}</p>
        <EnvPanel />
        <ContrastPanel />
      </details>
    </div>
  );
}
