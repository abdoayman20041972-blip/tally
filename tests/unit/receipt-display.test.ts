/** عرض رقم الفاتورة بالعربي: التاريخ المقروء ورقم اليوم (1 يناير 2027). */
import { describe, expect, it } from 'vitest';
import { receiptDateLabel, receiptDayNumber } from '../../src/domain/receipt-display';

describe('تاريخ الفاتورة المقروء', () => {
  it('اليوم والشهر والسنة بالعربي بأرقام لاتينية', () => {
    expect(receiptDateLabel('2027-01-01')).toBe('الجمعة 1 يناير 2027');
    expect(receiptDateLabel('2026-12-31')).toBe('الخميس 31 ديسمبر 2026');
  });

  it('تاريخ ناقص أو غلط = نص فاضي مش «Invalid Date»', () => {
    expect(receiptDateLabel(null)).toBe('');
    expect(receiptDateLabel('')).toBe('');
    expect(receiptDateLabel('مش تاريخ')).toBe('');
  });
});

describe('رقم الفاتورة في اليوم', () => {
  it('من day_seq من غير أصفار على الشمال', () => {
    expect(receiptDayNumber(1, 'P56-270101-0001')).toBe('1');
    expect(receiptDayNumber(12, 'P56-270101-0012')).toBe('12');
  });

  it('لو day_seq ناقص بيرجع للتسلسل اللي في الرقم نفسه', () => {
    expect(receiptDayNumber(null, 'P56-270101-0007')).toBe('7');
    expect(receiptDayNumber(null, 'مش رقم')).toBe('');
  });
});
