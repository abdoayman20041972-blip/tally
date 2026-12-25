import { describe, expect, it } from 'vitest';
import { formatMoney, formatWeight } from '../../src/domain/money';

/**
 * عرض الفلوس والأوزان (خطة 4.3 و10.3): قروش وجرام على الشاشة، أرقام إنجليزية
 * بفاصلة آلاف، من غير `toFixed`، والإجمالي من غير كسور والسعر بالقروش لو فيه.
 */
describe('عرض المبلغ', () => {
  it('الجنيه الصحيح من غير كسور وبفاصلة آلاف', () => {
    expect(formatMoney(125000)).toBe('1,250');
    expect(formatMoney(28000)).toBe('280');
    expect(formatMoney(0)).toBe('0');
  });

  it('السعر اللي فيه قروش بيظهر بالقروش', () => {
    expect(formatMoney(9550)).toBe('95.50');
    expect(formatMoney(1005)).toBe('10.05');
    expect(formatMoney(1)).toBe('0.01');
  });

  it('السالب بيتعرض بعلامته (رصيد عليه)', () => {
    expect(formatMoney(-1250)).toBe('-12.50');
    expect(formatMoney(-125000)).toBe('-1,250');
  });

  it('الملايين بتتجمّع صح', () => {
    expect(formatMoney(123456789)).toBe('1,234,567.89');
  });
});

describe('عرض الوزن', () => {
  it('الكيلو بتلات كسور', () => {
    expect(formatWeight(1250)).toBe('1.250');
    expect(formatWeight(250)).toBe('0.250');
    expect(formatWeight(0)).toBe('0.000');
    expect(formatWeight(12500)).toBe('12.500');
  });

  it('الأطنان بفاصلة آلاف', () => {
    expect(formatWeight(1234567)).toBe('1,234.567');
  });

  it('السالب بيتعرض بعلامته', () => {
    expect(formatWeight(-1500)).toBe('-1.500');
  });
});
