/**
 * أنواع عقد العمليات على الكلاينت (المرحلة 2، بند 1 و2).
 *
 * المصدر الملزم للعقد هو `supabase/migrations/0031_phase2_operations.sql`
 * (تحقق مغلق: أي مفتاح زيادة = `bad_payload`). الملف ده مرآة الكلاينت: بيبني
 * الحمولة بنفس المفاتيح اللي السيرفر بيقبلها، وبيرسم الكتابة المتفائلة محليًا،
 * وبيفهم شكل `current` اللي بيرجع مع `review`.
 */

/** الصف اللي العملية بتلمسه محليًا — أساس `before_json` وتحديد صدى الكتابة. */
export interface OpTarget {
  table: string;
  id: string;
}

/** أقل واجهة محتاجينها من معاملة قاعدة الجهاز (بتخلي المنطق قابل للاختبار). */
export interface OpTx {
  execute(sql: string, params: unknown[]): Promise<unknown>;
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
  getOptional<T>(sql: string, params: unknown[]): Promise<T | null>;
}

export type OpValues = Record<string, unknown>;

/** مواصفة نوع عملية: الحمولة، الصفوف المستهدفة، والكتابة المتفائلة. */
export interface OpSpec {
  kind: string;
  /** الجداول المتزامنة اللي النوع ده بيكتبها — بتحدد صدى الكتابة في الـconnector. */
  tables: string[];
  /** حمولة السيرفر بدون `op_id` و`performed_at` (الاتنين بيتحطوا في البوابة). */
  payload(values: OpValues): Record<string, unknown> | null;
  /** الصفوف اللي هتتلمس. نوع من غير صفوف = حمولة بس، الصف بييجي من المزامنة. */
  targets(tx: OpTx, values: OpValues, opId?: string): Promise<OpTarget[]>;
  /** الكتابة المتفائلة. نوع بدون صفوف = مفيش كتابة محلية. */
  apply(tx: OpTx, values: OpValues, targets: OpTarget[], opId?: string): Promise<void>;
  /** تطبيق `current` اللي السيرفر بيرجّعه مع `review` (شكله مختلف لكل نوع). */
  restoreCurrent?(tx: OpTx, current: Record<string, unknown>, targets: OpTarget[]): Promise<void>;
  /**
   * المصالحة بتشيل أي target مالهوش لقطة في `before_json` — يعني العملية هي
   * اللي أنشأته (دفعة، قيد آجل، سطر متفائل). مقصورة على أنواع البيع بقصد:
   * لأنواع تانية زي `set_prices` الـtarget هو صف موجود أصلاً، وشيله بالغلط
   * كارثة (مراجعة ميوز جولة 1، حرج-4).
   */
  dropCreated?: boolean;
  /**
   * النوع ده ممكن يمسح الصف محليًا (حذف عميل، 0092). المصالحة بتدور على الصف
   * بعد الـUPDATE وترجّعه بإدخال من اللقطة لو مش موجود — غير كده UPDATE على
   * صف متمسوح بيمشي في الفراغ. الأنواع التانية ما بتحتاجش الاستعلام الزيادة.
   */
  reinsertOnRestore?: boolean;
  /**
   * الأعمدة اللي النوع ده بيكتبها. المصالحة بترجّع **دي بس** من اللقطة، عشان
   * عملية مرفوضة ما تمسحش عمود تاني جه بالمزامنة من جهاز تاني (مراجعة ميوز
   * جولة 1، حرج-2). نوع من غير الدالة دي = كل الأعمدة (سلوك قديم).
   */
  touched?(values: OpValues): string[];
}

/** رد `apply_operation` زي ما 0031 بيرجّعه. */
/**
 * شكل لقطة الأسطر اللي `sale_lines_snapshot` بترجّعه: كائن فيه مصفوفة
 * `lines` وعناصرها `{line_id, qty, price, removed}` — مش صفوف الجدول.
 *
 * `product_id` و`name` و`unit` بيخلوا الجهاز يقدر يكتب سطر السيرفر الغائب
 * محليًا (مراجعة ميوز جولة 10: السطر الغائب كان بيتجاهل فيفضل مش موجود).
 */
export interface SaleLinesSnapshot {
  lines?: {
    line_id?: string;
    product_id?: string | null;
    name?: string | null;
    unit?: string | null;
    qty?: number;
    price?: number;
    removed?: boolean;
  }[];
  total?: number;
  lines_count?: number;
}

export interface ApplyReply {
  status?: string;
  reason?: string;
  op_id?: string;
  rows?: number;
  current?: Record<string, unknown>;
  /** لقطة أسطر السيرفر مع رفض `lines_diverged` — الجهاز بيزامن منها. */
  lines?: SaleLinesSnapshot | null;
  conflicts?: unknown;
}

export type OpOutcome = 'applied' | 'review' | 'rejected' | 'retry';

/** قراءة الرد: `applied` و`review` و`rejected` معروفة، وأي حاجة تانية إعادة. */
export function readReply(reply: ApplyReply | null): { outcome: OpOutcome; reason: string } {
  const status = reply?.status;
  const reason = typeof reply?.reason === 'string' ? reply.reason : '';
  if (status === 'applied') return { outcome: 'applied', reason };
  if (status === 'review') return { outcome: 'review', reason };
  if (status === 'rejected') return { outcome: 'rejected', reason };
  return { outcome: 'retry', reason: reason || 'unknown-response' };
}

/** أعمدة بنكتبها في SQL — مفيش اسم عمود جاي من بره غير اللي عدّى من هنا. */
export function safeColumn(name: string): boolean {
  return /^[a-z_][a-z0-9_]*$/.test(name) && name !== 'id';
}

export function safeTable(name: string): boolean {
  return /^[a-z_][a-z0-9_]*$/.test(name);
}
