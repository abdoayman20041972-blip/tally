/**
 * إرسال عملية التعديل (بند 1 و2): بيبني حمولة `edit_sale` أو `change_customer`
 * ويمرّرها للبوابة. اتفرز من `useEditSale` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { parseMoneyInput } from '../../domain/amount-input';
import type { EditLine, Settle } from '../../domain/edit';
import { settleWire } from '../../domain/settle';
import { readDeviceCode } from '../../data/repos/device';
import { submitOp } from '../../data/write-gate';
import type { SaleBaseSnapshotWire } from '../../domain/edit';

export interface SubmitEditInput {
  saleId: string;
  snapshot: SaleBaseSnapshotWire;
  /** تغيير العميل لوحده نوع عملية مستقل، مش تعديل سطور (بند 1). */
  customerOnly: boolean;
  lines: EditLine[];
  total: number;
  paidCash: number;
  onCredit: number;
  customerId: string | null;
  settle: Settle;
  refundText: string;
  /** الفائض القابل للرد بعد العملية — نفس رقم الحوار اللي المستخدم شافه. */
  surplus: number;
}

export async function submitEdit(input: SubmitEditInput): Promise<void> {
  const refund = parseMoneyInput(input.refundText);
  const refundAmount = refund.ok ? refund.piastres : 0;
  // التسوية بتتبني من الفائض الفعلي: اختيار `refund` قديم بعد ما الفائض يختفي
  // ما بيتبعتش، والرد الموجب اللي بيعدي الفائض بيوقف هنا برسالة مفهومة بدل
  // رفض السيرفر بعد ما التعديل كله يترفض.
  const wire = settleWire(input.settle, refundAmount, input.surplus);
  if (wire.problem) throw new Error(wire.problem);
  // كود الجهاز اللي بيكتب، مش كود مالك الفاتورة: السيرفر بيقارن الاتنين
  // ويرجّع `owner_changed` لو مختلفين (بند 1).
  const deviceCode = readDeviceCode();
  if (input.customerOnly) {
    await submitOp('change_customer', {
      saleId: input.saleId,
      deviceCode,
      baseRev: input.snapshot.rev,
      baseSnapshot: input.snapshot,
      customerId: input.customerId,
      settle: wire.settle,
      refundAmount: wire.refund,
      reason: null,
      dependsOn: [],
    });
    return;
  }
  await submitOp('edit_sale', {
    saleId: input.saleId,
    deviceCode,
    baseRev: input.snapshot.rev,
    baseSnapshot: input.snapshot,
    lines: input.lines.map((line) => ({
      lineId: line.lineId,
      productId: line.productId,
      qty: line.qty,
      unit: line.unit,
      price: line.price,
      originalPrice: line.originalPrice,
      removed: line.removed,
    })),
    total: input.total,
    paidCash: input.paidCash,
    onCredit: input.onCredit,
    customerId: input.customerId,
    settle: wire.settle,
    refundAmount: wire.refund,
    reason: null,
    dependsOn: [],
  });
}
