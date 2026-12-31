/**
 * فحص التواريخ الشاذة (المرحلة 6، بند 0) — مصدر واحد للفحص والاستبعاد.
 *
 * التاريخ الناقص، أو المستحيل (31 فبراير)، أو الشهر بره 01–12، أو المستقبلي
 * بتوقيت القاهرة، أو الأقدم من إنشاء المحل، أو الأبعد من 7 أيام عن وقت
 * التسجيل — كله **مستبعد من الحساب** ومعدود وموسوم في الشريط (قرار 7).
 *
 * الحدود هنا بتتحسب بالنص مش بـ`BETWEEN` على التاريخ: `2026-02-30` أكبر
 * نصيًا من `2026-02-28`، فكان بيخرج من المدى قبل ما يوصل للفحص ويختفي بصمت
 * (المراجعة الموحّدة، حرجة-1). عشان كده الشهر بيتقارن على أول 7 حروف.
 */
import { getDb } from '../db';
import type { BadDateSample } from '../../domain/report';

export interface BadDateReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

function readDb(db?: BadDateReadDb): BadDateReadDb {
  return db ?? (getDb() as unknown as BadDateReadDb);
}

/** الجداول اللي `business_date` بتاعتها بتدخل تقرير (كل مصادر الكاش والحركة). */
const DATED_TABLES = [
  'sales',
  'sale_payments',
  'purchases',
  'expenses',
  'customer_ledger',
  'supplier_ledger',
  'waste_logs',
];

/** كل الصفوف اللي ليها تاريخ تجاري، بشكل موحّد (تاريخ + وقت تسجيل + محل). */
function datedRowsSql(): string {
  return DATED_TABLES.map(
    (table) => `SELECT business_date, created_at, shop_id FROM ${table}`,
  ).join('\n       UNION ALL ');
}

/**
 * الصف الشاذ. البارامترات: النهاردة (القاهرة)، معرّف المحل (لتاريخ إنشائه).
 * `date(created_at,'localtime')` لأن الجهاز في القاهرة (نفس افتراض `localtime`
 * المسجل في DECISIONS)؛ وUTC كانت بتحوّل يوم التسجيل.
 *
 * `COALESCE` حول تاريخ إنشاء المحل مش تزيين: صف `shops` مش بينزل على الجهاز
 * (مفيش استريم ليه)، فالـsubquery بترجع NULL، و`business_date < NULL` بتدي
 * NULL، و`NOT (… OR NULL)` بتدي NULL — يعني **كل** صف يتستبعد والتقرير يطلع
 * أصفار من غير أي خطأ. لما تاريخ الإنشاء يبقى معروف، الشرط بيرجع زي ما هو.
 */
export function badRowSql(prefix = ''): string {
  const date = `${prefix}business_date`;
  const created = `${prefix}created_at`;
  return `(
    ${date} IS NULL
    OR ${date} NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
    OR substr(${date}, 6, 2) NOT BETWEEN '01' AND '12'
    OR substr(${date}, 9, 2) <> strftime('%d', ${date})
    OR ${date} > ?
    OR ${date} < COALESCE((SELECT date(s.created_at, 'localtime') FROM shops s WHERE s.id = ?), '0000-01-01')
    OR (${created} IS NOT NULL AND date(${created}, 'localtime') > date(${date}, '+7 days'))
  )`;
}

/** الصف الشاذ على الأعمدة بلا بادئة (أغلب الجداول). */
export const BAD_ROW_SQL = badRowSql();

/** بارامترات `BAD_ROW_SQL` بالترتيب. */
export function badRowParams(shopId: string, today: string): unknown[] {
  return [today, shopId];
}

/** شرط «صفوف الفترة النضيفة» — بيتضاف لكل قراءة بتدخل الحساب. */
export function cleanRangeSql(prefix = ''): string {
  return `${prefix}business_date BETWEEN ? AND ? AND NOT ${badRowSql(prefix)}`;
}

/** بارامترات `cleanRangeSql` بالترتيب: المدى ثم بارامترات الصف الشاذ. */
export function cleanRangeParams(
  shopId: string,
  from: string,
  to: string,
  today: string,
): unknown[] {
  return [from, to, ...badRowParams(shopId, today)];
}

/**
 * نسبة الصف الشاذ للفترة: بالنص لشهر الفترة (فالمستحيل بيدخل شهره)، والناقص
 * بتاريخ تسجيله. الفترة اليومية بتقارن اليوم كامل عشان ما تحسبش شهر كامل.
 */
export function periodSql(from: string, to: string): string {
  const singleDay = from === to;
  return `(
    (business_date IS NOT NULL AND substr(business_date, 1, 7) BETWEEN ? AND ?${
      singleDay ? ' AND substr(business_date, 1, 10) = ?' : ''
    })
    OR (business_date IS NULL AND date(created_at, 'localtime') BETWEEN ? AND ?)
    OR (business_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND date(created_at, 'localtime') BETWEEN ? AND ?)
  )`;
}

/** بارامترات `periodSql` بالترتيب. */
export function periodParams(from: string, to: string): unknown[] {
  const months = [from.slice(0, 7), to.slice(0, 7)];
  const out: unknown[] = [...months];
  if (from === to) out.push(from);
  out.push(from, to, from, to);
  return out;
}

/** عدد الصفوف الشاذة في الفترة. */
export async function readBadDates(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: BadDateReadDb,
): Promise<number> {
  const rows = await readDb(db).getAll<{ cnt: number }>(
    `SELECT COUNT(*) AS cnt FROM (
       ${datedRowsSql()}
     )
     WHERE shop_id = ? AND ${periodSql(from, to)} AND ${BAD_ROW_SQL}`,
    [shopId, ...periodParams(from, to), ...badRowParams(shopId, today)],
  );
  return Number(rows[0]?.cnt ?? 0);
}

/** أمثلة على الصفوف المستبعدة (3 كحد أقصى) — الشاشة بتترجم اسم الجدول. */
export async function readBadDateSamples(
  shopId: string,
  from: string,
  to: string,
  today: string,
  db?: BadDateReadDb,
): Promise<BadDateSample[]> {
  const rows = await readDb(db).getAll<{ business_date: string | null; source: string }>(
    `SELECT business_date, source FROM (
       ${DATED_TABLES.map(
         (table) => `SELECT business_date, '${table}' AS source, shop_id, created_at FROM ${table}`,
       ).join('\n       UNION ALL ')}
     )
     WHERE shop_id = ? AND ${periodSql(from, to)} AND ${BAD_ROW_SQL}
     LIMIT 3`,
    [shopId, ...periodParams(from, to), ...badRowParams(shopId, today)],
  );
  return rows.map((row) => ({ table: row.source, businessDate: row.business_date }));
}
