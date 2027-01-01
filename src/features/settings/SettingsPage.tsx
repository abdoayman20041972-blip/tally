/**
 * شاشة الإعدادات (طلب المستخدم، 1 يناير 2027): قسمان واضحان بدل قايمة كروت
 * طويلة — «الإعدادات العادية» لكل من دخل، و«إعدادات المالك» للمالك فقط.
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
import {
  SETTINGS_SECTIONS,
  visibleSettingsSections,
  type SettingsSection,
} from '../../domain/settings';
import { SettingsTabs } from './SettingsTabs';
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
  // مدخل «إعدادات المالك» من «المزيد» بيوصل بـ`?tab=owner` (طلب المستخدم،
  // 1 يناير 2027) — التبويبات جوه الشاشة زي ما هي.
  const [params] = useSearchParams();
  const [tab, setTab] = useState<SettingsSection>(
    initialTab ?? (params.get('tab') === 'owner' ? 'owner' : 'normal'),
  );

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
  const sections = SETTINGS_SECTIONS.filter((section) => allowed.includes(section.id));
  const active: SettingsSection = allowed.includes(tab) ? tab : 'normal';

  return (
    <div className="page settings">
      <PageHead title={t('settingsTitle')}>
        <span className="settings__version numeric">
          {t('settingsVersionChip', { version: APP_VERSION })}
        </span>
      </PageHead>

      {/* تبويب واحد مالوش معنى: القسم بيبان لوحده من غير شريط تبويبات. */}
      {sections.length > 1 ? (
        <SettingsTabs sections={sections} active={active} onChange={setTab} />
      ) : null}

      {active === 'normal' ? (
        <NormalSettings role={role} roleKnown={roleKnown} resetAt={resetAt} owner={owner} />
      ) : (
        <OwnerSettings />
      )}
    </div>
  );
}
