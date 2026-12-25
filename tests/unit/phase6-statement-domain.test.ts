import { describe, expect, it } from 'vitest';
import {
  customerStatement,
  sortEntries,
  statementKindFor,
  type StatementEntry,
} from '../../src/domain/statement';

function entry(over: Partial<StatementEntry> & { id: string }): StatementEntry {
  return {
    businessDate: '2026-01-20',
    at: '2026-01-20T10:00:00Z',
    kind: 'sale_credit',
    amount: 0,
    refId: null,
    voided: false,
    reversed: false,
    ...over,
  };
}

describe('كشف الحساب (بند 6)', () => {
  it('أنواع القيود من reasons في 0001', () => {
    expect(statementKindFor('opening_balance')).toBe('opening');
    expect(statementKindFor('sale_credit')).toBe('sale_credit');
    expect(statementKindFor('void')).toBe('sale_credit_void');
    expect(statementKindFor('collection')).toBe('collection');
    expect(statementKindFor('collection_void')).toBe('collection_void');
    expect(statementKindFor('adjust')).toBe('adjustment');
    expect(statementKindFor('something_new')).toBe('adjustment');
  });

  it('الترتيب بالتاريخ ثم الوقت ثم المعرف', () => {
    const sorted = sortEntries([
      entry({ id: 'c', businessDate: '2026-01-25' }),
      entry({ id: 'a', businessDate: '2026-01-05' }),
      entry({ id: 'b', businessDate: '2026-01-20', at: '2026-01-20T09:00:00Z' }),
    ]);
    expect(sorted.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('الرصيد التراكمي من الرصيد المرحّل', () => {
    const statement = customerStatement(2000, [
      entry({ id: 'v', businessDate: '2026-01-05', kind: 'sale_credit_void', amount: -2000 }),
      entry({ id: 's', businessDate: '2026-01-20', amount: 40000 }),
      entry({ id: 'c', businessDate: '2026-01-25', kind: 'collection', amount: -3000 }),
    ]);
    expect(statement.openingBalance).toBe(2000);
    expect(statement.lines.map((line) => line.balance)).toEqual([0, 40000, 37000]);
    expect(statement.closingBalance).toBe(37000);
  });

  it('فلتر فارغ: رصيد النهاية = الرصيد المرحّل', () => {
    const statement = customerStatement(1500, []);
    expect(statement.lines).toEqual([]);
    expect(statement.closingBalance).toBe(1500);
  });
});
