/**
 * صلاحية رؤية سجلات باقي الكاشيرين (قرار عبده، 23 ديسمبر).
 *
 * الحسم الحقيقي على السيرفر: سياسة `op_log_select` واستريم PowerSync (0028).
 * الدالة دي بتعرض نفس القاعدة في الواجهة، وبتتختبر لوحدها: الافتراضي ممنوع،
 * المنح بيفتح، والمالك دايمًا شايف الكل.
 */
export interface LogAccessMember {
  role: string;
  active: boolean;
  removed_at: string | null;
  /** العمود المتزامن من `shop_members` (0028) — افتراضيًا false. */
  can_view_all_logs: boolean | number;
}

/** عضو نشط غير مشال، ومالك أو ممنوح له السجل. أي حالة تانية = ممنوع. */
export function canViewAllLogs(member: LogAccessMember | null): boolean {
  if (!member) return false;
  if (!member.active || member.removed_at) return false;
  if (member.role === 'owner') return true;
  return member.can_view_all_logs === true || member.can_view_all_logs === 1;
}
