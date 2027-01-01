import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { SETTINGS_SECTIONS, visibleSettingsSections } from '../../src/domain/settings';

/**
 * طلب المستخدم (1 يناير 2027): «الإعدادات» قسمان — عادي لكل من دخل، ومالك
 * للمالك فقط ومخفي تمامًا لأي حد تاني. القاعدة هنا، والرسم في `SettingsPage`.
 */
describe('أقسام الإعدادات', () => {
  it('المالك بيشوف القسمين، والكاشير القسم العادي بس', () => {
    expect(visibleSettingsSections('owner')).toEqual(['normal', 'owner']);
    expect(visibleSettingsSections('cashier')).toEqual(['normal']);
  });

  it('الدور غير المعروف ما بيفتحش قسم المالك بالشك', () => {
    expect(visibleSettingsSections(null)).toEqual(['normal']);
  });

  it('الترتيب ثابت: العادي الأول وبعده المالك', () => {
    expect(SETTINGS_SECTIONS.map((section) => section.id)).toEqual(['normal', 'owner']);
  });

  it('شاشة الإعدادات بتبني أقسامها من القاعدة دي، وقسم المالك ملف مستقل', () => {
    const page = fs.readFileSync('src/features/settings/SettingsPage.tsx', 'utf8');
    expect(page).toMatch(/visibleSettingsSections/);
    const owner = fs.readFileSync('src/features/settings/OwnerSettings.tsx', 'utf8');
    // قسم المالك فيه الإدارة: الصلاحيات والحسابات.
    expect(owner).toMatch(/\/permissions/);
    expect(owner).toMatch(/\/cashiers/);
    const normal = fs.readFileSync('src/features/settings/NormalSettings.tsx', 'utf8');
    expect(normal).not.toMatch(/\/permissions|\/cashiers/);
  });
});
