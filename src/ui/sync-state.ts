/**
 * قرار حالة شارة المزامنة، منفصل عن المكوّن عشان يتختبر لوحده.
 *
 * القاعدة المهمة: «مشكلة» للحاجات اللي محتاجة تدخّل بس. فشل شبكة مؤقت ما بيقلبهاش
 * — الشارة تفضل «بتزامن» لحد ما الرفع ينجح (شوف data/sync-signal.ts).
 */
import type { SyncState } from './SyncPill';

export interface SyncStateInput {
  configured: boolean;
  signedIn: boolean;
  online: boolean;
  connected: boolean;
  /** null = العدد مش معروف: ما نعلنش «متزامنة» على شك. */
  pendingCount: number | null;
  error: string | null;
  /** آخر فشل رفع كان شبكة/سيرفر مؤقت (مش محتاج تدخّل). */
  transient: boolean;
  /** عمليات مستنية موافقة المالك (مراجعة جيمناي هليوم، عالي-5). */
  reviewCount?: number;
  /** آخر فشل رفع محتاج تدخّل، حتى لو `error` نفسه اتغيّر بعد كده. */
  problem?: boolean;
}

export function resolveSyncState(view: SyncStateInput): SyncState {
  if (!view.configured) return 'unconfigured';
  if (!view.signedIn) return 'signedOut';
  if (!view.online) return 'offline';
  if (view.problem || (view.error && !view.transient)) return 'problem';
  // عمليات مستنية قرار المالك: الشارة لازم تقولها، وإلا الشغل يبان خلص وهو موقوف.
  if ((view.reviewCount ?? 0) > 0) return 'review';
  // فيه عمليات مستنية الرفع = «بتزامن» مش «متزامنة»، حتى لو الاتصال قايم.
  if (view.connected && view.pendingCount === 0) return 'online';
  // عدد مجهول: «بتزامن» أصدق من «متزامنة».
  return 'syncing';
}
