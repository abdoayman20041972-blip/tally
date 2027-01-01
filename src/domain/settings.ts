/**
 * أقسام شاشة الإعدادات (طلب المستخدم، 1 يناير 2027).
 *
 * قسمان: «الإعدادات العادية» لكل من دخل، و«إعدادات المالك» للمالك فقط —
 * الصلاحيات والحسابات وكل إضافة أو إدارة. الدالة نقية عشان تتاخد من غير شاشة.
 */
import type { Role } from './permissions';

export type SettingsSection = 'normal' | 'owner';

export interface SettingsSectionSpec {
  id: SettingsSection;
  titleKey: 'settingsSectionNormal' | 'settingsSectionOwner';
  hintKey: 'settingsSectionNormalHint' | 'settingsSectionOwnerHint';
}

export const SETTINGS_SECTIONS: SettingsSectionSpec[] = [
  {
    id: 'normal',
    titleKey: 'settingsSectionNormal',
    hintKey: 'settingsSectionNormalHint',
  },
  {
    id: 'owner',
    titleKey: 'settingsSectionOwner',
    hintKey: 'settingsSectionOwnerHint',
  },
];

/**
 * الأقسام اللي تظهر لدور معيّن. الدور غير المعروف (لسه بيُجلب، أو فشل الجلب)
 * بيشوف القسم العادي بس: قسم المالك ما يظهرش بالشك.
 */
export function visibleSettingsSections(role: Role | null): SettingsSection[] {
  return role === 'owner' ? ['normal', 'owner'] : ['normal'];
}

/** أول قسم يفتح. */
export function defaultSettingsSection(role: Role | null): SettingsSection {
  void role;
  return 'normal';
}
