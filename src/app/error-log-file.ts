/**
 * تنزيل سجل الأخطاء كملف (طلب المستخدم، 1 يناير 2027).
 *
 * بيجمع حاجتين: سجل الجهاز المحلي (القديم والجديد)، والأخطاء اللي لسه في طابور
 * الرفع. الملف واحد، واسمه فيه الإصدار والتاريخ.
 */
import { readQueue } from '../data/client-errors';
import { readDeviceCode } from '../data/repos/device';
import { buildErrorExport, errorExportFileName, type ErrorExport } from '../infra/error-export';
import { readLog } from '../infra/logger';

export interface DownloadedErrorLog {
  file: ErrorExport;
  fileName: string;
}

/** بيبني الملف من غير تنزيل — للعرض والاختبار. */
export function collectErrorLog(now?: string): DownloadedErrorLog {
  const file = buildErrorExport({
    device: readDeviceCode(),
    local: readLog(),
    pending: readQueue(),
    ...(now ? { now } : {}),
  });
  return { file, fileName: errorExportFileName(file.version, file.exported_at) };
}

/** بينزّل الملف في المتصفح. بيرجّع الاسم وعدد الصفوف للعرض في الشاشة. */
export function downloadErrorLog(): DownloadedErrorLog {
  const collected = collectErrorLog();
  const blob = new Blob([JSON.stringify(collected.file, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = collected.fileName;
  link.click();
  URL.revokeObjectURL(url);
  return collected;
}
