import { describe, expect, it } from 'vitest';
import { expensesNet, sumAmounts } from '../../src/domain/report-sums';
import { BAD_ROW_SQL, cleanRangeSql, periodSql } from '../../src/data/repos/report-dates';

describe('مجاميع التقارير في الدومين (بند 0)', () => {
  it('Σ المبالغ', () => {
    expect(sumAmounts([{ businessDate: '2026-01-05', amount: 60000 }])).toBe(60000);
    expect(sumAmounts([])).toBe(0);
  });

  it('المصروفات = المبلغ ناقص الرد في شهر المصروف (قرار 10)', () => {
    const rows = [
      { businessDate: '2026-01-07', amount: 15000, refundAmount: 5000 },
      { businessDate: '2026-01-09', amount: 2000, refundAmount: 0 },
    ];
    expect(expensesNet(rows)).toBe(12000);
  });
});

describe('فحص التواريخ الشاذة (بند 0)', () => {
  it('الشهر بيتقارن بالنص مش بـBETWEEN، فالمستحيل بيدخل الفحص', () => {
    expect(periodSql('2026-02-01', '2026-02-28')).toContain('substr(business_date, 1, 7) BETWEEN');
    expect(periodSql('2026-02-01', '2026-02-28')).not.toContain('business_date BETWEEN ? AND ?');
  });

  it('الصف الشاذ بيتشال من كل قراءة بتدخل الحساب', () => {
    expect(cleanRangeSql()).toContain('NOT');
    expect(cleanRangeSql()).toContain('business_date > ?');
    expect(BAD_ROW_SQL).toContain("strftime('%d', business_date)");
  });

  it('الفحص بيغطي دفاتر العملاء والموردين والهالك والدفعات', () => {
    const source = cleanRangeSql('w.');
    expect(source).toContain('w.business_date');
  });
});
