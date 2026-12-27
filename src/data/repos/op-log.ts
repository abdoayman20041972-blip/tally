/**
 * سجل العمليات (خطة 5.2) — قراءة من القاعدة المحلية، والكتابة الوحيدة فيه
 * صلاحية رؤية السجل لكل كاشير (قرار 23 ديسمبر، 0028).
 */
import { getDb } from '../db';
import { supabase } from '../supabase';
import { submitOp } from '../write-gate';
import type { OperationRow } from '../../domain/op-log-group';
import { canViewAllLogs } from '../../domain/log-access';

export interface MemberLogAccessRow {
  id: string;
  displayName: string;
  canViewAllLogs: boolean;
}

/**
 * محل الحساب الحالي من صف العضوية المتزامن. مش بنسأل الشبكة: الصف بينزل
 * للجهاز حتى لو العضو موقوف، فالشاشة بتشتغل أوفلاين زي باقي الشاشات.
 */
export async function currentShopId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  // `getOptional` مش `get`: أول دخول بيحصل قبل ما صف العضوية ينزل بالمزامنة،
  // و`get` بترمي في الحالة دي فتقع الشاشة بدل ما تعرض «مفيش محل» (مراجعة
  // جيمناي هليوم، متوسط-12).
  const row = await getDb().getOptional<{ shop_id: string }>(
    'SELECT shop_id FROM shop_members WHERE user_id = ? LIMIT 1',
    [userId],
  );
  return row?.shop_id ?? null;
}

/** معرّف المستخدم الحالي من الجلسة — للشاشات اللي بتقارن `created_by`. */
export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

/** اللي بيعرض السجل: مين فاتح الشاشة، وبيشوف سجلات مين. */
export interface LogViewer {
  userId: string;
  shopId: string;
  /** المالك أو الكاشير الممنوح `can_view_all_logs` (0028). */
  seeAll: boolean;
  /** المالك بيشوف كل الصفوف؛ الممنوح بيشوف `shared` بس (الخطة، بند 4). */
  isOwner: boolean;
}

/**
 * القارئ الحالي من صف العضوية المتزامن. مش بنسأل الشبكة: الصف بينزل للجهاز
 * حتى لو العضو موقوف، فالشاشة بتشتغل أوفلاين زي باقي الشاشات.
 */
export async function currentLogViewer(): Promise<LogViewer | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  // بلا LIMIT 1: حساب واحد في أكتر من محل حالة مرفوضة أصلًا في `apply_operation`
  // (duplicate_membership)، ولو حصلت فاختيار صف عشوائي بيعرض سجل محل تاني
  // لنفس المستخدم. الأمان هنا إننا ما نعرضش حاجة، مش إننا نختار.
  const rows = await getDb().getAll<{
    shop_id: string | null;
    role: string | null;
    active: number | boolean | null;
    removed_at: string | null;
    can_view_all_logs: number | boolean | null;
  }>(
    `SELECT shop_id, role, active, removed_at, can_view_all_logs
       FROM shop_members WHERE user_id = ?`,
    [userId],
  );
  if (rows.length !== 1) return null;
  const row = rows[0];
  if (!row?.shop_id) return null;
  return {
    userId,
    shopId: row.shop_id,
    isOwner: row.role === 'owner',
    seeAll: canViewAllLogs({
      role: row.role ?? '',
      active: Boolean(row.active),
      removed_at: row.removed_at ?? null,
      can_view_all_logs: row.can_view_all_logs ?? false,
    }),
  };
}

/**
 * عمليات المحل زي ما هي على الجهاز، ومعاها اسم اللي عملها من
 * `shop_members.display_name` عن طريق `op_log.by`.
 *
 * الفلتر بالمحل مش زيادة: القاعدة المحلية ممكن يكون فيها صفوف محل تاني من حساب
 * سابق على نفس الجهاز (نفس باج النصوص في 1ed52fe)، والاستريم مفلتر بس القراءة
 * المحلية هي اللي بتحمي العرض.
 *
 * وفلتر `by` كمان مش زيادة (0028 + 0034): الخروج العادي ما بيمسحش القاعدة
 * المحلية (`signOutGuarded` بينادي `clearLocal: false`)، فجهاز المالك اللي
 * بيدخل عليه كاشير بعده لسه فيه كل صفوف المحل. الاستريم بيمنع تنزيل صفوف
 * الزمايل، والفلتر ده بيمنع عرض اللي نزل قبل كده. الطبقتين مع بعض = الكاشير
 * من غير منح ما يشوفش غير عملياته، سواء الصفوف وصلت دلوقتي أو كانت موجودة.
 */
export async function listOperations(viewer: LogViewer): Promise<OperationRow[]> {
  // `scope` بيحكم الممنوح: صفوفه هو + `shared`. صفوف `owner` فيها مبالغ
  // المشتريات والمصروفات وأرصدة الموردين، فما بتنزلش جهازه أصلًا (الاستريم) وما
  // بتتعرضش هنا كمان لو الصف كان موجود من قبل (جولة الفحص الخارجي، عالي-3).
  const seeShared = viewer.seeAll ? 1 : 0;
  const seeOwnerRows = viewer.isOwner ? 1 : 0;
  return getDb().getAll<OperationRow>(
    `SELECT o.id, o.at, o."by", o.kind, o.summary, m.display_name AS by_name
       FROM op_log o
       LEFT JOIN shop_members m ON m.user_id = o."by" AND m.shop_id = o.shop_id
      WHERE o.shop_id = ? AND (o."by" = ? OR (? = 1 AND (? = 1 OR o.scope = 'shared')))
      ORDER BY o.at DESC`,
    [viewer.shopId, viewer.userId, seeShared, seeOwnerRows],
  );
}

/** كاشيرين المحل النشطين — قايمة الصلاحية في شاشة صلاحيات الكاشير. */
export async function listMembersForLogAccess(shopId: string): Promise<MemberLogAccessRow[]> {
  const rows = await getDb().getAll<{
    id: string;
    display_name: string;
    can_view_all_logs: number | boolean;
  }>(
    `SELECT id, display_name, can_view_all_logs
       FROM shop_members
      WHERE shop_id = ? AND role = 'cashier' AND active = 1 AND removed_at IS NULL
      ORDER BY display_name`,
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    displayName: row.display_name,
    canViewAllLogs: Boolean(row.can_view_all_logs),
  }));
}

/**
 * التعديل محليًا زي باقي الجداول الإدارية؛ الرفع بيحوّله `apply_operation`
 * نوع `set_member_log_access` (شوف `admin-ops.ts`). مفيش كتابة مباشرة من
 * الكلاينت على `shop_members` — الصلاحية الوحيدة اللي بتمر من هنا.
 */
export async function setMemberLogAccess(memberId: string, allowed: boolean): Promise<void> {
  await submitOp('set_member_log_access', { member_id: memberId, allowed });
}
