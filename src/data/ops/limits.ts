/**
 * حدود عقد 0031 على الكلايت (المرحلة 2، بند 1).
 *
 * الأرقام هنا هي نفس أرقام `validate_operation` في
 * `supabase/migrations/0031_phase2_operations.sql` بالحرف، و`tests/unit/op-contract-parity.test.ts`
 * بيفشل لو رقم اتغيّر في السيرفر من غير ما يتغيّر هنا. الغرض: البوابة ترفض
 * محليًا اللي السيرفر كان هيرفضه، فالكتابة المتفائلة ما تتكتبش أصلًا بدل ما
 * تتكتب وترجع بعد دورة رفع.
 */

/** سقف الحمولة كلها (بايت) — `octet_length(p_payload::text) > 32768`. */
export const PAYLOAD_MAX_BYTES = 32768;
/** طول الاسم بعد trim (صنف أو عميل). */
export const NAME_MAX = 80;
/** طول الملاحظة بعد trim. */
export const NOTE_MAX = 500;
export const PHONE_MIN = 3;
export const PHONE_MAX = 32;
export const PRICE_MIN = 1;
export const PRICE_MAX = 10000000;
/** `base_price` = السعر اللي الجهاز شافه، و0 معناها «صنف لسه من غير سعر». */
export const BASE_PRICE_MIN = 0;
export const SORT_MIN = 0;
export const SORT_MAX = 9999;
export const BATCH_MIN = 1;
export const BATCH_MAX = 200;
export const CREDIT_LIMIT_MAX = 100000000;
export const OPENING_BALANCE_MAX = 100000000;
export const DEVICE_NAME_MAX = 40;

/** المرحلة 4 (بند 1 و4): حدود التعديل ومهلة التراجع. */
export const EDIT_LINES_MIN = 1;
export const EDIT_LINES_MAX = 100;
export const EDIT_QTY_MAX = 1000000;
export const EDIT_TOTAL_MAX = 100000000;
export const UNDO_MINUTES_MIN = 0;
export const UNDO_MINUTES_MAX = 10080;
export const UNDO_MINUTES_DEFAULT = 1440;
export const FORGIVE_REASON_MIN = 3;
export const FORGIVE_REASON_MAX = 200;
export const DEPENDS_ON_MAX = 50;

/** كود الجهاز: حرف كبير + 1..3 أرقام، أولها مش صفر. */
export const DEVICE_CODE = /^[A-Z][1-9][0-9]{0,2}$/;
/** شكل الهاتف المسموح على السيرفر. */
export const PHONE_SHAPE = /^[0-9+][0-9 +()-]*$/;
/** رقم الفاتورة (المرحلة 3، 0048): كود الجهاز-YYMMDD-تسلسل. */
export const RECEIPT_SHAPE = /^[A-Z][1-9][0-9]{0,2}-[0-9]{6}-[0-9]{4}$/;
/** `business_date` نص تاريخ بس. */
export const DATE_SHAPE = /^\d{4}-\d{2}-\d{2}$/;
export const UNITS = ['kg', 'piece', 'head'] as const;

/** رقم صحيح في نطاق [min, max] — نفس `is_valid_piastres` (مفيش كسور ولا سالب). */
export function piastres(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** نفس `is_valid_signed_piastres`: القيمة المطلقة ≤ max (الصفر مسموح هنا). */
export function signedPiastres(value: unknown, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= max;
}

/** اسم 1..80 بعد trim. */
export function nameOk(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= NAME_MAX;
}

/** هاتف: `null` مسموحة (معناها «اشيله»)، وغير كده 3..32 بالشكل المسموح. */
export function phoneOk(value: unknown): boolean {
  if (value === null) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= PHONE_MIN && trimmed.length <= PHONE_MAX && PHONE_SHAPE.test(trimmed);
}

/** ملاحظة: `null` مسموحة، وغير كده ≤ 500 بعد trim. */
export function noteOk(value: unknown): boolean {
  if (value === null) return true;
  return typeof value === 'string' && value.trim().length <= NOTE_MAX;
}

/** تاريخ `YYYY-MM-DD` موجود فعلًا (السيرفر بيحوّله لـdate، و13-45 بيرجع bad_payload). */
export function dateOk(value: unknown): boolean {
  if (typeof value !== 'string' || !DATE_SHAPE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function unitOk(value: unknown): boolean {
  return typeof value === 'string' && (UNITS as readonly string[]).includes(value);
}

/** طول النص بالبايت (UTF-8) — من غير أي اعتماد على بيئة التشغيل. */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code < 0x10000) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/** طول الحمولة بالبايت — زي ما السيرفر بيقيسها على نص الـjsonb (تقريبي للتحكم). */
export function payloadBytes(payload: Record<string, unknown>): number {
  return utf8Bytes(JSON.stringify(payload));
}

/** المرحلة 5 (0059/0060): سقوف المبالغ والكميات والأوزان. */
export const AMOUNT_MAX = 100000000;
export const BASE_REV_MAX = 100000000;
export const HEADS_MAX = 100000;
export const GRAMS_MAX = 10000000;
export const PRICE_PER_KG_MAX = 10000000;
export const QTY_MAX = 1000000;
// ---------- المرحلة 6 (بند 2): حدود الجرد ----------
// نفس أرقام `validate_operation` في 0070_phase6_reports.sql.
/** رؤوس الفراخ الحية. */
export const STOCK_LIVE_HEADS_MAX = 100000;
/** وزن الفراخ الحية بالجرام. */
export const STOCK_LIVE_GRAMS_MAX = 1000000000;
/** قيمة الفراخ الحية بالقروش — سقف عمود `integer` (الخطة طلبت 1e10، والعمود int). */
export const STOCK_LIVE_VALUE_MAX = 2147483647;
/** أقصى عدد سطور في الجرد الواحد. */
export const STOCK_LINES_MAX = 200;
/** كمية السطر (كجم/قطعة/رأس) — نفس سقف السيرفر. */
export const STOCK_QTY_MAX = 1000000;
/** قيمة السطر بالقروش — يدوية، مش qty × سعر. */
export const STOCK_VALUE_MAX = 1000000000;
/** شكل بصمة الجرد: SHA-256 نص صغير. */
export const DIGEST_SHAPE = /^[0-9a-f]{64}$/;
/** شكل الشهر التجاري `YYYY-MM`. */
export const MONTH_SHAPE = /^\d{4}-(0[1-9]|1[0-2])$/;
