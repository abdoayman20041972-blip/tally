/** وحدة الصنف بالعربي — ثابت مشترك بره ملف المكوّن (قاعدة fast refresh). */
import { t } from '../../i18n/ar';

export function unitLabel(unit: string): string {
  if (unit === 'kg') return t('unitKgLabel');
  if (unit === 'head') return t('unitHeadLabel');
  return t('unitPieceLabel');
}
