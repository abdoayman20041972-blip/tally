/** ملخص يوم وهمي للمعرض — ملف لوحده عشان قاعدة fast refresh (ملف المكوّنات
 * بيصدّر مكوّنات بس). */
import type { DayData } from '../features/sale/day-data';

/** ملخص يوم للمعرض: أرقام عرض، مش نصوص واجهة. */
export const demoDay = async (): Promise<DayData> => ({
  date: '2026-12-25',
  summary: {
    salesTotal: 184500,
    salesCount: 12,
    cashTotal: 120000,
    creditTotal: 64500,
    cashReturns: 5000,
    collections: 30000,
    openCount: 2,
    voidCount: 1,
  },
  pending: 1,
});
