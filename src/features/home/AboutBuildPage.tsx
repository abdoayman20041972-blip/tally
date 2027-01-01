/**
 * «عن النسخة» (29 ديسمبر): المكان اللي اتنقلت له بلوكات حالة البناء اللي كانت
 * على الرئيسية — إعداد البيئة، جدول الباليت والتباين، وطريقة التثبيت.
 *
 * للمالك بس (المسار محروس بـRequireOwner)، وموصول من «المزيد ← إدارة».
 */
import { t } from '../../i18n/ar';
import { ContrastPanel } from './ContrastPanel';
import { EnvPanel } from './EnvPanel';
import { InstallCard } from './InstallCard';

export function AboutBuildPage() {
  return (
    <div className="page">
      <section className="card">
        <img className="panel__logo" src="/icons/icon-512.png" alt="" width={96} height={96} />
        <h1 className="card__title">{t('aboutTitle')}</h1>
      </section>

      <InstallCard />
      <EnvPanel />
      <ContrastPanel />
    </div>
  );
}
