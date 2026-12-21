/**
 * سياسة الخروج: هل نمنع المستخدم من الخروج بسبب عمليات لسه ما اترفعتش؟
 *
 * عدّاد المعلّق ممكن يرجع `null` (فشل قراءة الطابور). الـ`null` مش دليل إن
 * فيه عمليات ضايعة، وكان بيقفل الخروج والمسح مع بعض من غير أي مخرج.
 * القاعدة: نمنع بس لما نعرف يقينًا إن فيه عمليات > 0؛ وغير كده نمشي،
 * و«المسح القسري» في تفاصيل المزامنة يفضل متاح كضمانة.
 */
export type SignOutDecision = 'proceed' | 'blocked';

export function signOutDecision(pending: number | null): SignOutDecision {
  return pending !== null && pending > 0 ? 'blocked' : 'proceed';
}
