/**
 * بيانات تجريبية لمعرض المراجعة (بند 9) — للإثبات البصري بس.
 *
 * الشاشة الحقيقية بتقرا `review_queue` من القاعدة؛ دي مجرد بطاقتين (تعارض سعر
 * وتعارض حد دين) عشان الشكل يتشاف على 390px و1280px في الثيمين من غير بيانات
 * محل ولا جلسة.
 */
import type { ReviewItem } from '../../domain/review-ops';

export const SAMPLE_REVIEW_ITEMS: ReviewItem[] = [
  {
    opId: '11111111-1111-4111-8111-111111111111',
    kind: 'set_prices',
    reason: 'price_conflict',
    byName: 'محمود',
    performedAt: '2026-12-24T08:12:00.000Z',
    note: null,
    payload: {
      kind: 'set_prices',
      op_id: '11111111-1111-4111-8111-111111111111',
      performed_at: '2026-12-24T08:12:00.000Z',
      items: [
        { product_id: 'p1', price: 13000, base_price: 12000 },
        { product_id: 'p2', price: 16000, base_price: 15000 },
      ],
    },
    before: {
      items: [
        { product_id: 'p1', name: 'لحمة بقري', unit: 'kg', price: 12500 },
        { product_id: 'p2', name: 'فراخ بلدي', unit: 'kg', price: 15000 },
      ],
    },
  },
  {
    opId: '22222222-2222-4222-8222-222222222222',
    kind: 'set_credit_limit',
    reason: 'credit_limit_conflict',
    byName: 'سعيد',
    performedAt: '2026-12-24T08:40:00.000Z',
    note: null,
    payload: {
      kind: 'set_credit_limit',
      op_id: '22222222-2222-4222-8222-222222222222',
      performed_at: '2026-12-24T08:40:00.000Z',
      customer_id: 'c1',
      credit_limit: 50000,
      base_credit_limit: null,
    },
    before: { customer_id: 'c1', name: 'أم خالد', credit_limit: null },
  },
];
