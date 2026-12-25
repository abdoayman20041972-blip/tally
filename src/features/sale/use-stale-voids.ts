/**
 * إلغاء الفواتير المهجورة (مراجعة GLM، متوسط-4).
 *
 * الفاتورة المفتوحة الفاضية الأقدم من 24 ساعة من جهاز صاحبها بتتلغي بسبب
 * `abandoned` لما الشاشة تفتح. السيرفر بيرفض أي فاتورة مش من مالكها، فالرفض
 * بيتجاهل بهدوء (مش خطأ مستخدم).
 */
import { useEffect } from 'react';
import { currentShopId } from '../../data/repos/op-log';
import { currentUserId } from '../../data/repos/identity';
import { listOpenSales } from '../../data/repos/sales';
import { voidOpenSale } from '../../app/sale-ops';

const DAY_MS = 24 * 60 * 60 * 1000;

export async function voidStaleOpenSales(now: number = Date.now()): Promise<number> {
  const shopId = await currentShopId();
  const userId = await currentUserId();
  if (!shopId || !userId) return 0;
  const open = await listOpenSales(shopId, userId);
  let done = 0;
  for (const row of open) {
    const opened = Date.parse(row.opened_at ?? '');
    if (!Number.isFinite(opened) || now - opened < DAY_MS) continue;
    try {
      await voidOpenSale({ saleId: row.id, baseRev: row.rev, reason: 'abandoned' });
      done += 1;
    } catch {
      // مش فاتورته أو اترفعت خلاص: مفيش حاجة تتقال للكاشير هنا.
    }
  }
  return done;
}

export function useStaleVoids(): void {
  useEffect(() => {
    void voidStaleOpenSales();
  }, []);
}
