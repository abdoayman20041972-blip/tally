import { beforeEach, describe, expect, it } from 'vitest';
import { logError } from '../../src/infra/logger';
import {
  clearClientErrorQueue,
  readQueue,
  type QueuedClientError,
} from '../../src/data/client-errors';
import { startClientErrorUpload } from '../../src/data/client-errors-boot';

/**
 * ربط الـlogger بالطابور (مراجعة ميوز ٧ب، مانع-1): من غير الاختبار ده الكاتب
 * والطابور كود ميت — الاختبارات القديمة بتقيس الدالة لوحدها، مش إن خطأ حقيقي
 * وصل من `logError` للسيرفر.
 */
describe('رفع أخطاء الكلاينت من الـlogger', () => {
  beforeEach(() => {
    localStorage.clear();
    clearClientErrorQueue();
  });

  it('خطأ حقيقي بيتخزن في الطابور وبيترفع', async () => {
    const batches: QueuedClientError[][] = [];
    const handle = startClientErrorUpload(async (batch) => {
      batches.push(batch);
      return { status: 'ok', inserted: batch.length, invalid: 0, limited: 0 };
    });

    logError('sale', new Error('فشل الحفظ a.b@shop.com'));
    await handle.flush();
    handle.stop();

    expect(batches.length).toBeGreaterThan(0);
    expect(batches.flat()).toHaveLength(1);
    expect(batches.flat()[0]?.message).toContain('[email]');
    expect(readQueue()).toHaveLength(0);
  });

  it('فشل الرفع ما بيولّدش صفوف جديدة بلا نهاية', async () => {
    const handle = startClientErrorUpload(async () => {
      throw new Error('offline');
    });

    logError('sale', new Error('boom'));
    await handle.flush();
    await handle.flush();
    handle.stop();

    // صف واحد بس: الخطأ اللي جوّه الرفع نفسه ما دخلش الطابور.
    expect(readQueue()).toHaveLength(1);
  });
});
