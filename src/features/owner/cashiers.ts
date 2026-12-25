/** مساعدات قايمة الكاشيرين (المرحلة 1، بند 6). */
import type { ManagedMember } from '../../app/manage-accounts';

const STATUS_RANK: Record<string, number> = { active: 0, disabled: 1, removed: 2 };

/** الشغالين الأول، وبعدين الموقوفين، وكل مجموعة بالاسم. */
export function sortCashiers(members: ManagedMember[]): ManagedMember[] {
  return [...members].sort((a, b) => {
    const rank = (STATUS_RANK[a.status] ?? 9) - (STATUS_RANK[b.status] ?? 9);
    if (rank !== 0) return rank;
    return a.display_name.localeCompare(b.display_name, 'ar');
  });
}

export function upsertCashier(members: ManagedMember[], member: ManagedMember): ManagedMember[] {
  const next = members.filter((item) => item.id !== member.id);
  next.push(member);
  return sortCashiers(next);
}

export function dropCashier(members: ManagedMember[], id: string): ManagedMember[] {
  return members.filter((item) => item.id !== id);
}

export function statusLabelKey(
  status: string,
): 'cashiersStatusActive' | 'cashiersStatusDisabled' | 'cashiersStatusRemoved' {
  if (status === 'active') return 'cashiersStatusActive';
  if (status === 'disabled') return 'cashiersStatusDisabled';
  return 'cashiersStatusRemoved';
}

/** كود حالة العضو من بيانات الشاشة — للحماية من رد غريب من السيرفر. */
export function memberStatusOf(member: ManagedMember): string {
  return typeof member.status === 'string' && member.status !== '' ? member.status : 'disabled';
}

/** وسم الصف: المالك بدوره، والكاشير بحالته (شغال/موقوف/مشال). */
export function memberTagKey(
  member: ManagedMember,
):
  | 'cashiersRoleOwner'
  | 'cashiersStatusActive'
  | 'cashiersStatusDisabled'
  | 'cashiersStatusRemoved' {
  return member.role === 'owner' ? 'cashiersRoleOwner' : statusLabelKey(member.status);
}
