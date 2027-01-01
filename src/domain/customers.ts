/**
 * منطق شاشة العملاء (المرحلة 2، بند 8): الرصيد، وحد الدين بتلات حالات،
 * والبحث، والترتيب بالأكثر ديناً. TS نقي: مفيش React ولا قاعدة بيانات.
 */

/** صف عميل زي ما الشاشة محتاجاه: بيانات العميل + رصيده من الدفتر. */
export interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  /** بالقروش: null = بلا حد، و0 = تنبيه من أول جنيه. */
  creditLimit: number | null;
  active: boolean;
  /** Σ customer_ledger.amount بالقروش: موجب = عليه، سالب = له. */
  balance: number;
}

/** ناحية الرصيد زي ما الشاشة بتكتبها: عليه / له / مسدد. */
export type BalanceSide = 'owes' | 'credit' | 'settled';

export function balanceSide(balance: number): BalanceSide {
  if (balance > 0) return 'owes';
  if (balance < 0) return 'credit';
  return 'settled';
}

/**
 * حد الدين بتلات حالات منفصلة (بند 1 وDECISIONS): `null` = بلا حد،
 * و`0` = تنبيه من أول جنيه، وأي رقم موجب = حد بالمبلغ. الاتنين الأولانيين
 * عمرهم ما يتلخبطوا لأن الحالة نوع مش رقم.
 */
export type CreditLimitState =
  { kind: 'none' } | { kind: 'zero' } | { kind: 'amount'; piastres: number };

export function creditLimitState(limit: number | null): CreditLimitState {
  if (limit === null) return { kind: 'none' };
  if (limit === 0) return { kind: 'zero' };
  return { kind: 'amount', piastres: limit };
}

/** عدّى الحد؟ «بلا حد» ما بتتعداش أبداً، و`0` معناها أي دين عليه عدّى. */
export function overLimit(row: CustomerRow): boolean {
  if (row.creditLimit === null) return false;
  return row.balance > row.creditLimit;
}

/**
 * وسم الصف الواحد (تبسيط 1 يناير 2027): الصف بيعرض وسم واحد بس، والأهم
 * بيكسب بالترتيب ده: محاولة بانتظار موافقة المالك (الحقل مقفول)، فتجاوز الحد،
 * فمتوقف، فمدين بلا حد. عميل مسدَّد أو ليه رصيد دائن بلا مشاكل = بلا وسم.
 */
export type CustomerTag = 'locked' | 'over' | 'stopped' | 'noLimit';

export function customerTag(row: CustomerRow, locked: boolean): CustomerTag | null {
  if (locked) return 'locked';
  if (overLimit(row)) return 'over';
  if (!row.active) return 'stopped';
  if (row.creditLimit === null && row.balance > 0) return 'noLimit';
  return null;
}

/**
 * حالة زر «إلغاء الرصيد الافتاحي» في صف العميل.
 *
 * الإلغاء مسموح للمالك طول ما القيد الافتتاحي هو القيد الوحيد في الدفتر
 * (قرار المالك، 24 ديسمبر). الزرار بيظهر في الحالة `ready` بس؛ والحالتين
 * التانيتين بيشرحوا للمالك ليه مش ظاهر بدل ما يدوس ويرجع له رفض من السيرفر.
 */
export type OpeningCancelState = 'none' | 'ready' | 'pending' | 'locked';

export function openingCancelState(input: {
  /** فيه قيد افتتاحي على العميل خلاص. */
  done: boolean;
  /** فيه إلغاء في الطابور لسه ما اترفعش. */
  pending: boolean;
  /** القيد الافتتاحي هو القيد الوحيد في الدفتر. */
  cancellable: boolean;
}): OpeningCancelState {
  if (!input.done) return 'none';
  if (input.pending) return 'pending';
  if (input.cancellable) return 'ready';
  return 'locked';
}

/** أرقام عربية/فارسية ← إنجليزية. مكتوبة بـ\u عشان قاعدة «ممنوع رقم عربي في الكود». */
function asciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

const TASHKEEL = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/g;

/**
 * تطبيع البحث: التشكيل بيتشال، والألف والياء والتاء المربوطة بتتوحّد،
 * والأرقام بتتحول. عشان «أحمد» يلاقي «احمد»، والتليفون المكتوب بأرقام عربية
 * يلاقي اللي مكتوب بأرقام إنجليزية.
 */
export function normalizeForSearch(text: string): string {
  return asciiDigits(text)
    .replace(TASHKEEL, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064a')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064a')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** البحث في الاسم والتليفون والملاحظة (الملاحظة هي اللقب/الشارع). */
export function matchesQuery(row: CustomerRow, query: string): boolean {
  const needle = normalizeForSearch(query);
  if (!needle) return true;
  const fields = [row.name, row.phone ?? '', row.note ?? ''];
  return fields.some((field) => normalizeForSearch(field).includes(needle));
}

/** الترتيب: «الأكثر ديناً» افتراضي، أو بالاسم. التعادل بالاسم دايماً. */
export type SortMode = 'owed' | 'name';

export function sortCustomers(rows: CustomerRow[], mode: SortMode = 'owed'): CustomerRow[] {
  const byName = (a: CustomerRow, b: CustomerRow) => a.name.localeCompare(b.name, 'ar');
  const copy = [...rows];
  if (mode === 'name') return copy.sort(byName);
  return copy.sort((a, b) => b.balance - a.balance || byName(a, b));
}

export function filterCustomers(
  rows: CustomerRow[],
  query: string,
  mode: SortMode = 'owed',
): CustomerRow[] {
  return sortCustomers(
    rows.filter((row) => matchesQuery(row, query)),
    mode,
  );
}
