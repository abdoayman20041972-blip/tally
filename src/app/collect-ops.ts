/**
 * التحصيل وتصحيح الرصيد الافتتاحي وإلغاء التحصيل (المرحلة 3، بند 10).
 * مقسوم من `sale-ops.ts` حسب المسؤولية (قاعدة الـ300 سطر)، وبيستخدم نفس
 * بوابة الكتابة ونفس التحقق المحلي.
 */
import { submitOp } from '../data/write-gate';
import { readDeviceCode } from '../data/repos/device';
import { currentUserId } from '../data/repos/identity';
import { currentShopId } from '../data/repos/op-log';
import { peekSeq } from '../data/repos/receipt-counter';
import { adjustedTotal, openingBalance } from '../data/repos/customer-ledger';
import { businessDate } from '../domain/report';
import { nextSeq } from '../domain/receipt';
import { SaleError, type Context } from './sale-ops';

/** نفس سياق العملية (محل/مستخدم/جهاز) — مصدره `sale-ops`. */
async function context(): Promise<Context> {
  const [shopId, userId] = await Promise.all([currentShopId(), currentUserId()]);
  if (!shopId || !userId) throw new SaleError('no_session');
  const deviceCode = readDeviceCode();
  if (deviceCode.startsWith('POC-')) throw new SaleError('device_not_sale');
  return { shopId, userId, deviceCode };
}

/** تحصيل دين: قيد واحد بمعرّف من الجهاز (التحصيل المزدوج مقفول بالفهرس). */
export async function collectDebt(input: {
  customerId: string;
  amount: number;
  note?: string | null;
}): Promise<void> {
  const { shopId, userId } = await context();
  await submitOp('collect_debt', {
    collection_id: crypto.randomUUID(),
    customer_id: input.customerId,
    amount: input.amount,
    business_date: businessDate(new Date()),
    shop_id: shopId,
    user_id: userId,
    ...(input.note ? { note: input.note } : {}),
  });
}

/** تصحيح الرصيد الافتتاحي: المبلغ = الفرق، وفي حدود القيد الافتتاحي. */
export async function adjustBalance(input: {
  customerId: string;
  amount: number;
  reason: string;
}): Promise<void> {
  const { shopId, userId } = await context();
  const opening = await openingBalance(input.customerId);
  if (!opening) throw new SaleError('adjust_without_opening_balance');
  const adjusted = await adjustedTotal(input.customerId);
  if (Math.abs(input.amount) > Math.abs(opening.amount))
    throw new SaleError('adjust_exceeds_opening');
  // نفس معادلة السيرفر (0049): السقف على الرصيد الناتج كامل — الافتتاحي +
  // التصحيحات المسجلة + الجديد. من غير الافتتاحي العميل كان بيسمح بتصحيح
  // السيرفر بيرفضه، فالرفض كان ييجي بعد الرفع برسالة عامة (مراجعة GLM، متوسط-1).
  if (Math.abs(opening.amount + adjusted + input.amount) > Math.abs(opening.amount)) {
    throw new SaleError('adjust_exceeds_opening');
  }
  await submitOp('adjust_customer_balance', {
    adjustment_id: crypto.randomUUID(),
    customer_id: input.customerId,
    amount: input.amount,
    reason: input.reason.trim(),
    business_date: businessDate(new Date()),
    shop_id: shopId,
    user_id: userId,
  });
}

/** إلغاء تحصيل: قيد عكسي مربوط بـ`reversed_ref_id` (بند 10). */
export async function voidCollection(input: { entryId: string; reason: string }): Promise<void> {
  const { shopId, userId, deviceCode } = await context();
  await submitOp('void_collection', {
    collection_entry_id: input.entryId,
    reason: input.reason.trim(),
    business_date: businessDate(new Date()),
    device_code: deviceCode,
    shop_id: shopId,
    user_id: userId,
  });
}

/** آخر تسلسل معروف لليوم (لعرضه في الشاشة قبل الفتح). */
export async function peekNextSeq(): Promise<{ deviceCode: string; date: string; seq: number }> {
  const deviceCode = readDeviceCode();
  const date = businessDate(new Date());
  return { deviceCode, date, seq: nextSeq(await peekSeq(deviceCode, date)) };
}
