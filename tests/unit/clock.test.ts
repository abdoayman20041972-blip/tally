import { describe, expect, it } from 'vitest';
import { cairoBusinessDate } from '../../src/infra/clock';

describe('التاريخ التجاري (خطة 5.1)', () => {
  it('بيتحسب بتوقيت القاهرة مش UTC', () => {
    // 22:30 UTC = 00:30 بتوقيت القاهرة (UTC+2) → اليوم اللي بعده.
    expect(cairoBusinessDate(new Date('2026-12-21T22:30:00Z'))).toBe('2026-12-22');
    expect(cairoBusinessDate(new Date('2026-12-21T10:00:00Z'))).toBe('2026-12-21');
  });

  it('الصيغة YYYY-MM-DD', () => {
    expect(cairoBusinessDate(new Date('2026-01-05T12:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
