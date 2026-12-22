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
 * نتيجة فحص العضوية. «مفيش عضوية» و«الفحص نفسه فشل» حالتين مختلفتين:
 * الأولى معناها خروج، والتانية (أوفلاين أو خطأ شبكة) معناها كمّل محليًا
 * كتطبيق offline-first (مراجعة 9، 2.3).
 */
export type MembershipLookup =
  { status: 'ok'; membership: MyMembership } | { status: 'none' } | { status: 'error' };

/** فحص العضوية بنتيجة مميّزة — ده اللي الحرّاس بيستخدموه. */
export async function lookupMyMembership(): Promise<MembershipLookup> {
  if (!supabase) return { status: 'error' };
  const { data, error } = await supabase
    .from('shop_members')
    .select('shop_id, display_name, role, active, removed_at, pin_reset_at')
    .maybeSingle();
  if (error) return { status: 'error' };
  if (!data) return { status: 'none' };
  return { status: 'ok', membership: data as MyMembership };
}

/**
 * صف عضوية المستخدم الحالي، أو null لو مفيش (أو فيه أكتر من صف — الحالة دي
 * مرفوضة أصلًا في apply_operation، وmaybeSingle بترجّع خطأ معاها).
 * اللي محتاج يفرّق بين «مفيش» و«فشل» يستخدم `lookupMyMembership`.
 */
export async function getMyMembership(): Promise<MyMembership | null> {
  const result = await lookupMyMembership();
  return result.status === 'ok' ? result.membership : null;
}

/** مالك نشط: owner + active + مش مشال. نفس شرط callerIsOwner في الدالة. */
export function isOwner(membership: MyMembership | null): boolean {
  return isOwnerMembership(membership);
}
