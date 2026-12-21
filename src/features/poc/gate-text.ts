/**
 * نص حكم بوابة الصلاحيات، في ملف لوحده عشان مكوّنات React تفضل مكوّنات بس
 * (قاعدة fast refresh) والمنطق يبقى قابل للاختبار لوحده.
 */
import { t } from '../../i18n/ar';
import type { GateResult } from './gate';

/**
 * أولوية النص: النجاح، بعده «مش معروف»، بعده الفشل العام. نص «صفر صفوف»
 * بيوصف حالة واحدة بس (anon مرفوض + العضو مسموح بصفر صفوف) ومش من حقه
 * يغطي فشل عام زي anon مسموح.
 */
export function verdictText(gate: GateResult): string {
  if (gate.verdict === 'pass') return t('pocGatePass');
  if (gate.verdict === 'unknown') return t('pocGateUnknown');
  // من غير جلسة، الحكم «مش قابلة للاختبار» مش «مش مطابقة»: نص الحالة التانية مضلل.
  if (gate.verdict === 'signed-out') return t('pocGateNotTestable');
  if (gate.anon.outcome === 'denied' && gate.member.outcome === 'empty') {
    return t('pocGateEmptyVerdict');
  }
  return t('pocGateFail');
}
