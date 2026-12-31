import { beforeEach, describe, expect, it } from 'vitest';
import {
  CLIENT_ERROR_BATCH_MAX,
  CLIENT_ERROR_QUEUE_MAX,
  clearClientErrorQueue,
  flushClientErrors,
  pendingClientErrors,
  queueClientError,
  readQueue,
  type QueuedClientError,
  type SubmitResult,
} from '../../src/data/client-errors';

/** رفع وهمي بيرجّع نتيجة محددة، وبيسجل الدفعات اللي وصلته. */
function fakeSubmit(result: SubmitResult) {
  const batches: QueuedClientError[][] = [];
  return {
    batches,
    submit: async (batch: QueuedClientError[]) => {
      batches.push(batch);
      return result;
    },
  };
}

describe('أخطاء الكلاينت (المرحلة ٧ب، بند ٦)', () => {
  beforeEach(() => {
    localStorage.clear();
    clearClientErrorQueue();
  });

  it('بيدخل الخطأ في الطابور منقّى', () => {
    queueClientError('sale', new Error('فشل عند a.b@shop.com ورقم 01012345678'));
    const rows = readQueue();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.message).toContain('[email]');
    expect(rows[0]?.message).toContain('[number]');
    expect(rows[0]?.message).not.toContain('01012345678');
    expect(rows[0]?.device_code).toMatch(/[A-Za-z0-9-]{2,16}/);
  });

  it('الطابور بيقف عند الحد ويرمي الأقدم', () => {
    for (let i = 0; i < CLIENT_ERROR_QUEUE_MAX + 5; i += 1) {
      queueClientError('sale', new Error(`err-${i}`));
    }
    const rows = readQueue();
    expect(rows).toHaveLength(CLIENT_ERROR_QUEUE_MAX);
    expect(rows[0]?.message).toContain('err-5');
    expect(rows[rows.length - 1]?.message).toContain(`err-${CLIENT_ERROR_QUEUE_MAX + 4}`);
    expect(pendingClientErrors()).toBe(CLIENT_ERROR_QUEUE_MAX);
  });

  it('الرفع بيبعت ٢٠ صف كحد أقصى ويشيل اللي اترفع', async () => {
    for (let i = 0; i < 25; i += 1) queueClientError('sale', new Error(`e${i}`));
    const fake = fakeSubmit({
      status: 'ok',
      inserted: CLIENT_ERROR_BATCH_MAX,
      invalid: 0,
      limited: 0,
    });

    const first = await flushClientErrors(fake.submit);
    expect(fake.batches).toHaveLength(1);
    expect(fake.batches[0]).toHaveLength(CLIENT_ERROR_BATCH_MAX);
    expect(first).toEqual({ status: 'sent', sent: CLIENT_ERROR_BATCH_MAX, pending: 5 });

    const second = await flushClientErrors(fake.submit);
    expect(second).toEqual({ status: 'sent', sent: 5, pending: 0 });
    expect(readQueue()).toHaveLength(0);
  });

  it('الصفوف اللي اتصادت بالحد اليومي بتفضل في الطابور', async () => {
    for (let i = 0; i < 3; i += 1) queueClientError('sale', new Error(`x${i}`));
    const fake = fakeSubmit({ status: 'rate_limited', inserted: 1, invalid: 0, limited: 2 });

    const outcome = await flushClientErrors(fake.submit);
    expect(outcome).toEqual({ status: 'rate_limited', sent: 1, pending: 2 });
    expect(readQueue()).toHaveLength(2);
  });

  it('الصف المرفوض على السيرفر بيتشال من الطابور', async () => {
    queueClientError('sale', new Error('bad'));
    const fake = fakeSubmit({ status: 'ok', inserted: 0, invalid: 1, limited: 0 });

    const outcome = await flushClientErrors(fake.submit);
    expect(outcome.status).toBe('sent');
    expect(readQueue()).toHaveLength(0);
  });

  it('فشل الشبكة بيسيب الطابور زي ما هو', async () => {
    queueClientError('sale', new Error('net'));
    const submit = async () => {
      throw new Error('offline');
    };

    const outcome = await flushClientErrors(submit);
    expect(outcome).toEqual({ status: 'offline', sent: 0, pending: 1 });
    expect(readQueue()).toHaveLength(1);
  });

  it('طابور فاضي = مفيش نداء للسيرفر', async () => {
    const fake = fakeSubmit({ status: 'ok', inserted: 0, invalid: 0, limited: 0 });
    const outcome = await flushClientErrors(fake.submit);
    expect(outcome).toEqual({ status: 'idle', sent: 0, pending: 0 });
    expect(fake.batches).toHaveLength(0);
  });

  it('الصفوف المش شكلها بتتجاهل عند القراءة', () => {
    localStorage.setItem(
      'tally.client_errors.v1',
      JSON.stringify([
        { id: 'x' },
        { id: 'y', device_code: 'd', area: 'a', message: 'm', stack: '', at: 'now' },
      ]),
    );
    const rows = readQueue();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe('y');
  });
});

describe('الرفع ما بيضيّعش خطأ بيتسجل أثناءه', () => {
  beforeEach(() => {
    localStorage.clear();
    clearClientErrorQueue();
  });

  it('صف دخل الطابور أثناء الرفع بيفضل ويتاخد في اللفة الجاية', async () => {
    queueClientError('sale', new Error('first'));
    let injected = false;
    const submit = async (batch: QueuedClientError[]) => {
      if (!injected) {
        injected = true;
        // بالظبط السيناريو اللي الحارس اتعمل عشانه: خطأ أثناء انتظار الشبكة.
        queueClientError('sale', new Error('during-flush'));
      }
      return { status: 'ok' as const, inserted: batch.length, invalid: 0, limited: 0 };
    };

    const first = await flushClientErrors(submit);
    expect(first.sent).toBe(1);
    const left = readQueue();
    expect(left).toHaveLength(1);
    expect(left[0]?.message).toContain('during-flush');

    const second = await flushClientErrors(submit);
    expect(second.sent).toBe(1);
    expect(readQueue()).toHaveLength(0);
  });
});
