/**
 * فحص التواريخ الشاذة (المرحلة 6، بند 0) — مقسوم عن `report-data.ts` عشان
 * قاعدة الـ300 سطر: التاريخ الناقص (بيتحسب على شهر التسجيل)، أو المستحيل، أو
 * المستقبلي، أو الأبعد من 7 أيام عن وقت التسجيل — كله بيتستبعد وموسوم.
 */
import { getDb } from '../db';

export interface BadDateReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: BadDateReadDb): BadDateReadDb {
  return db ?? (getDb() as unknown as BadDateReadDb);
}

/**
 * عدد الصفوف اللي تاريخها مش صالح (بند 0): ناقص، أو شكله غلط، أو مستحيل
 * (مثل 31 فبراير)، أو في المستقبل بتوقيت القاهرة، أو فرقه عن وقت التسجيل
 * أكتر من 7 أيام (الحد اللي بيسمح بأسبوع أوفلاين كامل).
 */
export async function readBadDates(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: BadDateReadDb,
): Promise<number> {
  const rows = await readDb(db).getAll<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM (
       SELECT business_date, created_at, shop_id FROM sales
       UNION ALL SELECT business_date, created_at, shop_id FROM purchases
       UNION ALL SELECT business_date, created_at, shop_id FROM expenses
     )
     WHERE shop_id = ?
       AND (
         (business_date IS NULL AND date(created_at) BETWEEN ? AND ?)
         OR business_date BETWEEN ? AND ?
       )
       AND (
         business_date IS NULL
         OR substr(business_date, 6, 2) NOT BETWEEN '01' AND '12'
         OR business_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
         -- تاريخ مستحيل: SQLite بيطبّع 31 فبراير لـ3 مارس، فاليوم بيتغيّر.
         OR substr(business_date, 9, 2) <> strftime('%d', business_date)
         OR business_date > ?
         OR (created_at IS NOT NULL AND date(created_at) > date(business_date, '+7 days'))
       )`,
    [shopId, from, to, from, to, today],
  );
  return Number(rows[0]?.cnt ?? 0);
}

/** أمثلة على الصفوف المستبعدة (3 كحد أقصى) — التقرير بيعرضها مع العدد. */
export async function readBadDateSamples(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: BadDateReadDb,
): Promise<string[]> {
  const rows = await readDb(db).getAll<{ business_date: string | null; source: string }>(
    `SELECT business_date, source FROM (
       SELECT business_date, 'sales' AS source, shop_id, created_at FROM sales
       UNION ALL SELECT business_date, 'purchases', shop_id, created_at FROM purchases
       UNION ALL SELECT business_date, 'expenses', shop_id, created_at FROM expenses
     )
     WHERE shop_id = ?
       AND (
         (business_date IS NULL AND date(created_at) BETWEEN ? AND ?)
         OR business_date BETWEEN ? AND ?
       )
       AND (
         business_date IS NULL
         OR substr(business_date, 6, 2) NOT BETWEEN '01' AND '12'
         OR business_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
         OR substr(business_date, 9, 2) <> strftime('%d', business_date)
         OR business_date > ?
         OR (created_at IS NOT NULL AND date(created_at) > date(business_date, '+7 days'))
       )
     LIMIT 3`,
    [shopId, from, to, from, to, today],
  );
  return rows.map((row) => `${row.source}:${row.business_date ?? 'null'}`);
}
