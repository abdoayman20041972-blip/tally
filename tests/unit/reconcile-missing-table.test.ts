import { describe, expect, it } from 'vitest';
import { restoreTables } from '../../src/data/ops/edits-shared';
import type { OpTx } from '../../src/data/ops/types';

/**
 * مصالحة جدول مش موجود على الجهاز (مراجعة ميوز، جولة 3 عالي-9):
 * `PRAGMA table_info` على جدول غائب بيرجع فاضي، والكود القديم كان بياخد ده
 * معناها «اقبل كل الأعمدة» ويكتب على جدول مش موجود، فالمعاملة كلها ترمي
 * والطابور يعلّق. الصح: الجدول الغائب بيتخطى.
 */

function txWith(columns: string[]): { tx: OpTx; writes: string[] } {
  const writes: string[] = [];
  const tx: OpTx = {
    async execute(sql: string) {
      writes.push(sql);
      return { rowsAffected: 1 };
    },
    async getAll<T>() {
      return columns.map((name) => ({ name })) as T[];
    },
    async getOptional<T>() {
      return null as T | null;
    },
  };
  return { tx, writes };
}

describe('مصالحة جدول غائب', () => {
  it('بتتخطى الجدول الغائب بدل ما تكتب عليه وتعلّق المصالحة', async () => {
    const { tx, writes } = txWith([]);
    await restoreTables(tx, { tables: { sale_lines: [{ id: 'l1', sale_id: 's1', qty: 2 }] } });
    expect(writes.some((sql) => /insert|replace/i.test(sql))).toBe(false);
  });

  it('حذف السطور الشبحية بيتخطى لما الجدول مش موجود محليًا', async () => {
    // current بتيجي دايمًا بـsales[0].id وsale_lines، والـDELETE كان بيتنفذ على
    // جدول مش موجود فيرمي ويعطّل الطابور (مراجعة ميوز، جولة 4 عالي-2).
    const { tx, writes } = txWith([]);
    await restoreTables(tx, {
      tables: { sales: [{ id: 's1', total: 1000 }], sale_lines: [{ id: 'l1', sale_id: 's1' }] },
    });
    expect(writes.some((sql) => /delete/i.test(sql))).toBe(false);
  });

  it('الجدول الموجود بيكتب أعمدته المعروفة بس', async () => {
    const { tx, writes } = txWith(['id', 'sale_id', 'qty']);
    await restoreTables(tx, {
      tables: { sale_lines: [{ id: 'l1', sale_id: 's1', qty: 2, server_only: 'x' }] },
    });
    const insert = writes.find((sql) => /insert|replace/i.test(sql));
    expect(insert).toBeDefined();
    expect(insert).not.toContain('server_only');
  });
});
