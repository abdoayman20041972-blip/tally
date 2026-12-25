/**
 * كمية السطر من مدخل شاشة البيع (المرحلة ٣، بند ٤ و٦).
 *
 * وضعان: «بالوزن» بياخد الكمية زي ما المستخدم كتبها (كيلو بكسور، قطعة عدد صحيح)،
 * و«بالمبلغ» بيحوّل المبلغ لوزن بس للصنف اللي سعره للكيلو.
 *
 * «بالمبلغ» لصنف بالقطعة/الراس كان بيطلع كمية ×1000 (قطعة بـ50 ج ومبلغ 100 ج =
 * 2000 قطعة وإجمالي 1000 ج)، فبقى مرفوض برسالة واضحة بدل بيع بكمية غلط
 * (مراجعة ميوز جولة 1، حرج-7).
 */
import { parseMoneyInput } from '../../domain/amount-input';
import { gramsForAmount, parseQtyInput, type Unit } from '../../domain/sale';

/** رسايل الخطأ اللي الشاشة بتعرضها — مفاتيح i18n بالحرف عشان `t()` يتحقق منها. */
export type AddQtyError = 'saleErrQty' | 'saleErrPrice' | 'saleErrAmountKg';

export type AddQty = { ok: true; qty: number } | { ok: false; error: AddQtyError };

export function qtyForAdd(
  mode: 'weight' | 'amount',
  text: string,
  unit: Unit,
  price: number,
): AddQty {
  if (!text) return { ok: false, error: 'saleErrQty' };
  if (mode === 'weight') {
    const parsed = parseQtyInput(text, unit);
    return parsed.ok ? { ok: true, qty: parsed.qty } : { ok: false, error: 'saleErrQty' };
  }
  if (unit !== 'kg') return { ok: false, error: 'saleErrAmountKg' };
  const amount = parseMoneyInput(text);
  if (!amount.ok) return { ok: false, error: 'saleErrPrice' };
  const qty = gramsForAmount(amount.piastres, price);
  if (qty === null || qty <= 0) return { ok: false, error: 'saleErrQty' };
  return { ok: true, qty };
}
