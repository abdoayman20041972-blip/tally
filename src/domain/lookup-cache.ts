/**
 * كاش صغير لنتيجة فحص واحدة (مراجعة 16): العضوية بتتفحص عند كل تنقّل، وكان
 * كل mount بيعمل طلب جديد. هنا: نتيجة صالحة لمدة قصيرة، ونداء واحد مشترك
 * للطلبات المتزامنة، وإبطال صريح عند الدخول/الخروج.
 */
export interface LookupCache<T> {
  /** النتيجة المخزنة لو لسه صالحة، من غير أي طلب. */
  peek(): T | null;
  /** بينفّذ `run` إلا لو فيه نتيجة صالحة أو طلب شغال. */
  get(run: () => Promise<T>): Promise<T>;
  invalidate(): void;
}

export function createLookupCache<T>(ttlMs: number, now: () => number = Date.now): LookupCache<T> {
  let cachedAt: number | null = null;
  let cached: T | null = null;
  let inflight: Promise<T> | null = null;

  function fresh(): boolean {
    return cachedAt !== null && now() - cachedAt < ttlMs;
  }

  return {
    peek() {
      return fresh() ? cached : null;
    },
    get(run) {
      if (fresh()) return Promise.resolve(cached as T);
      if (inflight) return inflight;
      inflight = run()
        .then((result) => {
          cached = result;
          cachedAt = now();
          return result;
        })
        .finally(() => {
          inflight = null;
        });
      return inflight;
    },
    invalidate() {
      cached = null;
      cachedAt = null;
      inflight = null;
    },
  };
}
