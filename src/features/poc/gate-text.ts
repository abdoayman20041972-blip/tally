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
/**
 * جمع «صف» في العربية: صفر / واحد / مثنى / 3-10 / 11-99 / 100 وأضعافها.
 * «{count} صف» اللي كانت معروضة كانت غلط في كل عدد إلا 100 وأضعافها.
 */
export function rowsLabel(count: number): string {
  if (count === 0) return t('pocGateRowsZero');
  if (count === 1) return t('pocGateRowsOne');
  if (count === 2) return t('pocGateRowsTwo');
  const remainder = count % 100;
  if (remainder >= 3 && remainder <= 10) return t('pocGateRowsFew', { count });
  if (remainder >= 11 && remainder <= 99) return t('pocGateRowsMany', { count });
  return t('pocGateRowsOther', { count });
}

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
