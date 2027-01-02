/**
 * شاشة الإعدادات (طلب المستخدم، 1 يناير 2027): قسمان واضحان بدل قايمة كروت
 * طويلة — «الإعدادات العامة» لكل من دخل، و«إعدادات المالك» للمالك فقط.
 *
 * قسم المالك ما بيترسمش خالص لغير المالك (مش مخفي بالـCSS)، والتحقق النهائي
 * على السيرفر زي باقي الشاشات الإدارية.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { APP_VERSION } from '../../infra/version';
import { PageHead } from '../../ui/PageHead';
import { isOwner, lookupMyMembership } from '../../data/repos/membership';
import { visibleSettingsSections, type SettingsSection } from '../../domain/settings';
import { NormalSettings } from './NormalSettings';
import { OwnerSettings } from './OwnerSettings';

export interface SettingsPageProps {
  /** للمعرض البصري: الدور جاهز بدل جلب العضوية. */
  viewAs?: 'owner' | 'cashier';
  /** للمعرض البصري: يفتح قسم معيّن من غير ضغط. */
  initialTab?: SettingsSection;
}

export function SettingsPage({ viewAs, initialTab }: SettingsPageProps = {}) {
  const [owner, setOwner] = useState(viewAs === 'owner');
  const [roleKnown, setRoleKnown] = useState(Boolean(viewAs));
  const [resetAt, setResetAt] = useState<string | null>(null);
  // مدخلان في «المزيد» (طلب المستخدم، 1 يناير 2027): `/settings` بيفتح العادي،
  // و`/settings?tab=owner` بيفتح المالك. مفيش تبويبات جوه الشاشة — المدخل نفسه
  // هو اللي بيحدد القسم.
  const [params] = useSearchParams();
  const wanted: SettingsSection =
    initialTab ?? (params.get('tab') === 'owner' ? 'owner' : 'normal');

  useEffect(() => {
    if (viewAs) return;
    void lookupMyMembership().then((lookup) => {
      // فشل الجلب أو غياب الصف = الدور لسه مش معروف، والحفظ محجوب (مراجعة 9، 2.6).
      if (lookup.status !== 'ok') return;
      setOwner(isOwner(lookup.membership));
      setResetAt(lookup.membership.pin_reset_at);
      setRoleKnown(true);
    });
  }, [viewAs]);

  const role = owner ? 'owner' : 'cashier';
  const allowed = visibleSettingsSections(roleKnown ? role : null);
  const active: SettingsSection = allowed.includes(wanted) ? wanted : 'normal';

  return (
    <div className="page settings">
      <PageHead title={t('settingsTitle')} />

      {active === 'normal' ? (
        <NormalSettings role={role} roleKnown={roleKnown} resetAt={resetAt} owner={owner} />
      ) : (
        <OwnerSettings />
      )}

      {/* النسخة تحت خالص في النص (طلب المستخدم، 1 يناير 2027): «الإصدار 1.0.2»
          بس — من غير شا ولا شريط جنب العنوان. */}
      <p className="settings__version-footer numeric">
        {t('settingsVersionChip', { version: APP_VERSION })}
      </p>
    </div>
  );
}
