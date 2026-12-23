import { describe, expect, it, vi } from 'vitest';
import { createLookupCache } from '../../src/domain/lookup-cache';

describe('كاش فحص العضوية (مراجعة 16)', () => {
  it('نداءان متزامنان بينفذوا طلب واحد', async () => {
    const now = 0;
    const cache = createLookupCache<string>(60_000, () => now);
    const run = vi.fn(async () => 'ok');
    const [a, b] = await Promise.all([cache.get(run), cache.get(run)]);
    expect(a).toBe('ok');
    expect(b).toBe('ok');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('النتيجة بتتخدم من الكاش لحد ما المهلة تخلص', async () => {
    let now = 0;
    const cache = createLookupCache<string>(60_000, () => now);
    const run = vi.fn(async () => 'ok');
    await cache.get(run);
    now = 30_000;
    await cache.get(run);
    expect(run).toHaveBeenCalledTimes(1);
    now = 61_000;
    await cache.get(run);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('peek بيرجع النتيجة الصالحة بس', async () => {
    let now = 0;
    const cache = createLookupCache<string>(1_000, () => now);
    expect(cache.peek()).toBeNull();
    await cache.get(async () => 'ok');
    expect(cache.peek()).toBe('ok');
    now = 2_000;
    expect(cache.peek()).toBeNull();
  });

  it('طلب شغال وقت الإبطال ما بيكتبش نتيجة قديمة', async () => {
    const cache = createLookupCache<string>(60_000);
    let release: (value: string) => void = () => {};
    const slow = cache.get(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        }),
    );
    cache.invalidate();
    release('قديمة');
    await slow;
    expect(cache.peek()).toBeNull();
  });

  it('مهلة الخطأ أقصر من مهلة النجاح', async () => {
    let now = 0;
    const cache = createLookupCache<string>(
      60_000,
      () => now,
      (value) => (value === 'error' ? 5_000 : 60_000),
    );
    await cache.get(async () => 'error');
    now = 6_000;
    expect(cache.peek()).toBeNull();
    await cache.get(async () => 'ok');
    now = 30_000;
    expect(cache.peek()).toBe('ok');
  });

  it('invalidate بيجبر طلب جديد', async () => {
    const cache = createLookupCache<string>(60_000);
    const run = vi.fn(async () => 'ok');
    await cache.get(run);
    cache.invalidate();
    await cache.get(run);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
