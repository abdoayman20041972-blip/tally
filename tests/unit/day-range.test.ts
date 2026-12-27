import { describe, expect, it } from 'vitest';
import { dayRangeUtc } from '../../src/domain/day-range';

describe('مدى اليوم بتوقيت القاهرة (م-1)', () => {
  it('الشتا: القاهرة UTC+2 فاليوم يبدأ 22:00 من اليوم السابق', () => {
    expect(dayRangeUtc('2026-12-27')).toEqual({
      start: '2026-12-26T22:00:00.000Z',
      end: '2026-12-27T22:00:00.000Z',
    });
  });

  it('الصيف: القاهرة UTC+3', () => {
    expect(dayRangeUtc('2026-07-15')).toEqual({
      start: '2026-07-14T21:00:00.000Z',
      end: '2026-07-15T21:00:00.000Z',
    });
  });

  it('يوم مش صالح بيرجع مدى فاضي مش استثناء', () => {
    const range = dayRangeUtc('not-a-day');
    expect(range.start).toBe(range.end);
  });
});
