/**
 * كشف حساب العميل (المرحلة 6، بند 6): رصيد مرحّل + قيود بأنواعها + رصيد تراكمي.
 *
 * المصدر `customer_ledger` (قاعدة 6.4: الرصيد = مجموع `amount`)، والمبالغ
 * موقّعة — التحصيل سالب والفاتورة الآجلة موجبة — فالمجموع هو الرصيد.
 */
export type StatementKind =
  | 'opening'
  | 'sale_credit'
  | 'sale_credit_void'
  | 'adjustment'
  | 'collection'
  | 'collection_void'
  | 'forgiveness'
  | 'refund';

/** قيد واحد في الكشف. */
export interface StatementEntry {
  id: string;
  /** التاريخ التجاري `YYYY-MM-DD` — بيه بيتفلتر الشهر. */
  businessDate: string;
  /** وقت التسجيل (ترتيب داخل نفس اليوم). */
  at: string;
  kind: StatementKind;
  /** المبلغ موقّع (موجب = على العميل، سالب = له). */
  amount: number;
  refId: string | null;
  /** القيد ملغي، أو ده القيد العكسي بتاعه. */
  voided: boolean;
  reversed: boolean;
}

export interface StatementLine extends StatementEntry {
  balance: number;
}

export interface Statement {
  openingBalance: number;
  lines: StatementLine[];
  closingBalance: number;
}

/** `customer_ledger.reason` ← نوع الكشف. الأنواع من قيد 0001 بالحرف. */
export function statementKindFor(reason: string): StatementKind {
  switch (reason) {
    case 'opening_balance':
      return 'opening';
    case 'sale_credit':
      return 'sale_credit';
    case 'void':
      return 'sale_credit_void';
    case 'collection':
      return 'collection';
    case 'collection_void':
      return 'collection_void';
    case 'adjust':
      return 'adjustment';
    default:
      // سبب جديد من مرحلة تانية: بيتعرض كتصحيح بدل ما يختفي من الكشف.
      return 'adjustment';
  }
}

/** ترتيب القيود: التاريخ التجاري، وبعده وقت التسجيل، وبعده المعرف. */
export function sortEntries(entries: StatementEntry[]): StatementEntry[] {
  return [...entries].sort((left, right) => {
    if (left.businessDate !== right.businessDate) {
      return left.businessDate < right.businessDate ? -1 : 1;
    }
    if (left.at !== right.at) return left.at < right.at ? -1 : 1;
    if (left.id === right.id) return 0;
    return left.id < right.id ? -1 : 1;
  });
}

/**
 * الكشف: `openingBalance` هو الرصيد قبل أول يوم في الفترة، وكل سطر بيضيف
 * مبلغه على الرصيد التراكمي، ورصيد النهاية = الرصيد حتى آخر قيد في الفترة.
 */
export function customerStatement(openingBalance: number, entries: StatementEntry[]): Statement {
  let balance = openingBalance;
  const lines = sortEntries(entries).map((entry) => {
    balance += entry.amount;
    return { ...entry, balance };
  });
  return { openingBalance, lines, closingBalance: balance };
}
