/**
 * إصدار التطبيق ووقت البناء (1 يناير 2027).
 *
 * القيمتان تُحقنان وقت البناء من `package.json` عبر `vite.config.ts`، ولهما بديل
 * آمن في الاختبارات وفي المعرض البصري حيث لا يوجد تحقين. سجل الأخطاء بيكتب
 * الاتنين مع كل صف عشان المالك يعرف أي إصدار فيه أي خطأ.
 */
declare const __APP_VERSION__: string | undefined;
declare const __BUILD_TIME__: string | undefined;
declare const __COMMIT_SHA__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';

export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';

/** شا الكوميت اللي اتبنى منه البندل — بيتغيّر مع كل نشر. */
export const APP_COMMIT: string =
  typeof __COMMIT_SHA__ === 'string' && __COMMIT_SHA__ ? __COMMIT_SHA__.slice(0, 7) : '';

/**
 * «0.1.0 · a1b2c3d» — نسخة البناء الحقيقية: رقم الحزمة + شا الكوميت اللي
 * اتبنى منه البندل، فبتتغيّر مع كل نشر (طلب المستخدم، 1 يناير 2027).
 * لو الشا مش متاح (معرض/اختبارات) بيرجع تاريخ البناء، وإلا الرقم لوحده.
 */
export function versionLabel(
  version: string = APP_VERSION,
  build: string = BUILD_TIME,
  commit: string = APP_COMMIT,
): string {
  if (commit) return `${version} · ${commit}`;
  const day = build.slice(0, 10);
  return day ? `${version} · ${day}` : version;
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/**
 * تاريخ ووقت مقروءان بالتوقيت المحلي للجهاز: `2027-01-01 16:20`.
 * التنسيق ثابت (مش `toLocaleString`) عشان الملف المصدَّر يتقارن ويتقرأ في أي مكان.
 */
export function formatDateTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return `${date} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
