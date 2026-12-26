/**
 * تجميع سجل العمليات في أقسام: قسم لكل عضو، والأحدث الأول جوه كل قسم
 * (قرار عبده، 23 ديسمبر).
 *
 * الترتيب بيتم على الوقت نفسه مش على نص الـISO، لأن صيغتين (بمسافة أو بـT)
 * ممكن يتلاقوا في نفس القاعدة المحلية، والمقارنة الحرفية بينهم بتغلط.
 */
export interface OperationRow {
  id: string;
  at: string;
  by: string | null;
  kind: string;
  summary: string | null;
  /** `shop_members.display_name` للعضو اللي عمل العملية (null لو الصف مش متزامن). */
  by_name: string | null;
  /** تفاصيل العملية زي ما السيرفر كتبها (`set_prices` بتحط الدفعة هنا). */
  flags?: string | null;
}

export interface OperationSection {
  memberId: string | null;
  name: string | null;
  rows: OperationRow[];
}

function timeOf(row: OperationRow): number {
  const parsed = Date.parse(row.at);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function groupOperations(rows: OperationRow[]): OperationSection[] {
  const sorted = [...rows].sort((a, b) => timeOf(b) - timeOf(a));
  const sections: OperationSection[] = [];
  const index = new Map<string, OperationSection>();
  for (const row of sorted) {
    const key = row.by ?? '';
    let section = index.get(key);
    if (!section) {
      section = { memberId: row.by, name: row.by_name, rows: [] };
      index.set(key, section);
      sections.push(section);
    }
    section.rows.push(row);
  }
  return sections;
}
