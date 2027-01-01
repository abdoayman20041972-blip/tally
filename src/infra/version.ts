/**
 * إصدار التطبيق ووقت البناء (1 يناير 2027).
 *
 * القيمتان تُحقنان وقت البناء من `package.json` عبر `vite.config.ts`، ولهما بديل
 * آمن في الاختبارات وفي المعرض البصري حيث لا يوجد تحقين. سجل الأخطاء بيكتب
 * الاتنين مع كل صف عشان المالك يعرف أي إصدار فيه أي خطأ.
 */
declare const __APP_VERSION__: string | undefined;
declare const __BUILD_TIME__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';

export const BUILD_TIME: string = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '';

/** «0.1.0» أو «0.1.0 · 2027-01-01» لو وقت البناء معروف. */
export function versionLabel(version: string = APP_VERSION, build: string = BUILD_TIME): string {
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
