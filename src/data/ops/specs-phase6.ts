/**
 * أنواع المرحلة 6 على الكلاينت (بند 2): الجرد والإقرار.
 *
 * النوعين **بحمولة بس** — مالهمش كتابة متفائلة محلية (`targets` فاضية). القرار
 * المكتوب في الخطة: الجرد اللي لسه ما وصلش للسيرفر مش داخل في الافتتاحي ولا
 * الختامي، فالتقرير على جهاز المالك أوفلاين بعد الجرد مباشرة بيقول «لا يُحسب»
 * بسبب `count_pending`. الصف بينزل بالمزامنة، وساعتها بس بيتحسب.
 */
import type { OpSpec } from './types';

export const PHASE6_SPECS: OpSpec[] = [
  {
    kind: 'record_stock_count',
    tables: [],
    payload(values) {
      return {
        stock_count_id: values.stock_count_id,
        target_month: values.target_month,
        counted_at: values.counted_at,
        live_heads: values.live_heads,
        live_grams: values.live_grams,
        live_value: values.live_value,
        count_digest: values.count_digest,
        lines: values.lines,
        note: values.note ?? null,
        supersedes_id: values.supersedes_id ?? null,
      };
    },
    async targets() {
      return [];
    },
    async apply() {
      // مفيش صف محلي: الجرد بيظهر بعد المزامنة، والحالة «مستني الرفع» من الطابور.
    },
  },
  {
    kind: 'set_opening_zero_ack',
    tables: [],
    payload(values) {
      return { month: values.month, supersedes_id: values.supersedes_id ?? null };
    },
    async targets() {
      return [];
    },
    async apply() {
      // مفيش صف محلي: الإقرار بيظهر بعد المزامنة.
    },
  },
];
