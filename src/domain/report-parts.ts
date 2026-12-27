/**
 * أجزاء صغيرة من حساب التقرير (المرحلة 6) — مقسومة عن `report.ts` عشان قاعدة
 * الـ300 سطر، ومستوردة منه.
 */
import { cairoDayStart } from './dates';
import type { CountRow, OpeningResult } from './stock';
import type { MonthlyReport } from './report';

/** الجرد الناقص: الختامي الأول، وبعده الافتتاحي لو هو اللي ناقص (عالية-5). */
export function partialCountOf(
  closingRow: CountRow | null,
  opening: OpeningResult,
): MonthlyReport['partialCount'] {
  if (closingRow?.partial) {
    return { linesCount: closingRow.linesCount, activeProducts: closingRow.activeProducts };
  }
  if (opening.partial) {
    return { linesCount: opening.linesCount, activeProducts: opening.activeProducts };
  }
  return null;
}

/** آخر مزامنة أقدم من نهاية الشهر المطلوب (بتوقيت القاهرة) = التقرير ناقص. */
export function staleSyncFor(lastSyncAt: string | null, monthEndDate: string): boolean {
  if (lastSyncAt === null) return false;
  const synced = Date.parse(lastSyncAt);
  if (Number.isNaN(synced)) return false;
  // بداية اليوم اللي بعد آخر يوم في الشهر: أي مزامنة قبله ما شافتش آخر يوم.
  const nextDay = new Date(Date.parse(`${monthEndDate}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10);
  return synced < cairoDayStart(nextDay);
}
