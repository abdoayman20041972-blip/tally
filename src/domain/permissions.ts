/**
 * صلاحيات الكاشير في الواجهة (خطة 7.7 و9.1).
 *
 * الحسم الحقيقي على السيرفر: `apply_operation` بترفض النوع اللي صلاحيته مقفولة،
 * والاستريمات بتقفل اللي لازم يتقفل. الدالة دي بتعرض نفس القاعدة في الواجهة:
 * المالك عنده كل حاجة، والكاشير بياخد اللي مفتوح له بس، وأي حالة مش معروفة = ممنوع
 * (fail-closed) — الشاشة ما تفتحش على شك.
 */

/** الـ21 مفتاح في `cashier_permissions` (0011 + 0076) — مصدر واحد للاسم في الواجهة. */
export const PERMISSION_KEYS = [
  'sale_open',
  'collect_debt',
  'edit_line_price',
  'daily_prices',
  'void_sale',
  'fix_weight',
  'fix_price',
  'edit_saved_sale_items',
  'change_customer_or_payment',
  'void_collection',
  'add_customer',
  'set_credit_limit',
  'full_edit_history',
  'manage_products',
  'manage_suppliers_purchases',
  'manage_expenses',
  'stock_count',
  'full_daily_summary',
  'monthly_report',
  // المرحلة 4 (بند 1): عميل الفاتورة مفتاح لوحده، وchange_customer_or_payment
  // بيفضل للدفع/الآجل بس (0076).
  'change_customer',
  // رد الرصيد الدائن نقدي — مالك بس افتراضيًا (0076).
  'refund_customer_credit',
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

/**
 * مفاتيح مالك-بس على السيرفر (0034): زر حد الدين، و`validate_operation` بترفض
 * أنواعه بـ`owner_only` قبل ما تبص على المفتاح. الشاشة بتعرضه «مالك بس» بدل ما
 * تدّي وهم إنه بيفتح حاجة.
 *
 * `manage_products` خرج من القايمة (جولة الفحص الخارجي، متوسط-9): أنواع الأصناف
 * نفسها مالك-بس في `validate_operation_core` بغض النظر عن المفتاح، لكن الهالك
 * (`record_waste`/`correct_waste`) متسجل على المفتاح ده في 0058 والخطة بتحط
 * الهالك في قايمة الكاشير — فالمفتاح بقى معروض للتفعيل عشان يفتح الهالك بس.
 *
 * `refund_customer_credit` (0076، ع-4) زيادة من المرحلة 4: رد الرصيد الدائن نقدي
 * قراره للمالك، والسيرفر بيرفضه لأي دور تاني، فالشاشة ما تعرضهوش ولا تسمح بمنحه.
 */
export const OWNER_ONLY_PERMISSIONS = ['set_credit_limit', 'refund_customer_credit'] as const;

export function isOwnerOnlyPermission(action: string): boolean {
  return (OWNER_ONLY_PERMISSIONS as readonly string[]).includes(action);
}

/** خريطة المفتاح لقيمته من القاعدة المحلية (القراءة بتحوّل 0/1 لـboolean). */
export type PermissionMap = Record<string, boolean>;

export type Role = 'owner' | 'cashier';

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}

/**
 * هل الدور ده يقدر يعمل الفعل ده؟ الدور لسه مش معروف (null) = ممنوع،
 * والمفتاح الغايب من الخريطة = ممنوع. المالك مستثنى من الخريطة لأنه مش كاشير.
 */
export function canDo(
  role: Role | null,
  permissions: PermissionMap,
  action: PermissionKey,
): boolean {
  if (role === 'owner') return true;
  if (role !== 'cashier') return false;
  if (isOwnerOnlyPermission(action)) return false;
  return permissions[action] === true;
}
