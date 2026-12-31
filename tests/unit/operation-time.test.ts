import { describe, expect, it } from 'vitest';
import { formatOperationTime } from '../../src/features/operations/operation-time';

describe('وقت العملية', () => {
  it('بيرتب اليوم والشهر والوقت ويعزل مجموعات الأرقام من اتجاه النص', () => {
    const at = new Date(2026, 11, 24, 22, 40).toISOString();

    expect(formatOperationTime(at)).toBe('\u206624\u2069 ديسمبر · \u206610:40\u2069 م');
  });

  it('يرجع null للتاريخ غير الصالح', () => {
    expect(formatOperationTime('not-a-date')).toBeNull();
  });
});
