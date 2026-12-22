/** عضوية المستخدم الحالي (المرحلة 1، بند 6). RLS بتسمح له يقرا صفه هو بس. */
import { supabase } from '../supabase';
import { isOwnerMembership } from '../../domain/auth';

export type MemberRole = 'owner' | 'cashier';

export interface MyMembership {
  shop_id: string;
  display_name: string;
  role: MemberRole;
  active: boolean;
  removed_at: string | null;
  /** آخر مرة المالك طلب PIN جديد — الجهاز بيلغي الـPIN المحلي لو أقدم من كده. */
  pin_reset_at: string | null;
}

/**
 * صف عضوية المستخدم الحالي، أو null لو مفيش (أو فيه أكتر من صف — الحالة دي
 * مرفوضة أصلًا في apply_operation، وmaybeSingle بترجّع خطأ معاها).
 */
export async function getMyMembership(): Promise<MyMembership | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('shop_members')
    .select('shop_id, display_name, role, active, removed_at, pin_reset_at')
    .maybeSingle();
  if (error || !data) return null;
  return data as MyMembership;
}

/** مالك نشط: owner + active + مش مشال. نفس شرط callerIsOwner في الدالة. */
export function isOwner(membership: MyMembership | null): boolean {
  return isOwnerMembership(membership);
}
