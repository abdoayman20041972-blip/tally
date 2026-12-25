/**
 * كاش صغير لنتيجة فحص واحدة (مراجعة 16 و17): العضوية بتتفحص عند كل تنقّل، وكان
 * كل mount بيعمل طلب جديد. هنا: نتيجة صالحة لمدة قصيرة، ونداء واحد مشترك
 * للطلبات المتزامنة، وإبطال صريح عند الدخول/الخروج.
 *
 * `invalidate` بيزوّد عدّاد جيل، فأي طلب كان شغال وقت الإبطال ما بيقدرش يكتب
 * نتيجة قديمة فوق الكاش الجديد.
 */
export interface LookupCache<T> {
  /** النتيجة المخزنة لو لسه صالحة، من غير أي طلب. */
  peek(): T | null;
  /** بينفّذ `run` إلا لو فيه نتيجة صالحة أو طلب شغال. */
  get(run: () => Promise<T>): Promise<T>;
  invalidate(): void;
}

export function createLookupCache<T>(
  ttlMs: number,
  now: () => number = Date.now,
  ttlFor?: (value: T) => number,
): LookupCache<T> {
  let cachedAt: number | null = null;
  let cached: T | null = null;
  let cachedTtl = ttlMs;
  let inflight: Promise<T> | null = null;
  let generation = 0;

  function fresh(): boolean {
    return cachedAt !== null && now() - cachedAt < cachedTtl;
  }

  return {
    peek() {
      return fresh() ? cached : null;
    },
    get(run) {
      if (fresh()) return Promise.resolve(cached as T);
      if (inflight) return inflight;
      const startedAt = generation;
      inflight = run()
        .then((result) => {
          // نتيجة جيل اتلغى ما بتكتبش فوق الكاش.
          if (startedAt === generation) {
            cached = result;
            cachedAt = now();
            cachedTtl = ttlFor ? ttlFor(result) : ttlMs;
          }
          return result;
        })
        .finally(() => {
          if (startedAt === generation) inflight = null;
        });
      return inflight;
    },
    invalidate() {
      generation += 1;
      cached = null;
      cachedAt = null;
      inflight = null;
    },
  };
}
