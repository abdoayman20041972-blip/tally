// @vitest-environment node
import { describe, expect, it, beforeAll } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readCashFlow, readRetroAdjustments, readWaste } from '../../src/data/repos/report-data';
import { readSalesRows, readExpenseRows } from '../../src/data/repos/report-totals';
import { readBadDates } from '../../src/data/repos/report-dates';

/**
 * تنفيذ SQL التقارير على SQLite حقيقية (مراجعة ميوز جولة 5).
 *
 * الاختبارات اللي بتقرا نص الـSQL من قاعدة وهمية ما بتكشفش عمود ناقص في
 * `UNION` — وده اللي وقّع `readCashFlow` (created_at مش في ناتج الـUNION).
 * هنا الاستعلامات بتتنفذ فعلًا، فأي عمود أو دالة غلط بتفشل.
 */
const SHOP = 's1';
const TODAY = '2026-02-10';

let conn: DatabaseSync;

function adapter() {
  return {
    async getAll<T>(sql: string, params: unknown[]): Promise<T[]> {
      return conn.prepare(sql).all(...(params as never[])) as T[];
    },
  };
}

beforeAll(() => {
  conn = new DatabaseSync(':memory:');
  conn.exec(`
    create table shops (id text primary key, name text, created_at text);
    create table sale_payments (id text, shop_id text, kind text, amount integer,
      business_date text, created_at text);
    create table customer_ledger (id text, shop_id text, reason text, amount integer,
      business_date text, created_at text);
    create table supplier_ledger (id text, shop_id text, reason text, amount integer,
      business_date text, created_at text);
    create table expenses (id text, shop_id text, amount integer, refund_amount integer,
      voided_at text, business_date text, created_at text);
    create table waste_logs (id text, shop_id text, product_id text, qty integer, unit text,
      business_date text, created_at text);
    create table products (id text, unit text, price integer);
    create table sales (id text, shop_id text, status text, total integer, on_credit integer,
      voided_at text, business_date text, created_at text);
    create table purchases (id text, shop_id text, status text, total integer,
      business_date text, created_at text);
  `);
  conn.exec(`
    insert into shops values ('${SHOP}', 'محل', '2025-01-01T00:00:00Z');
    insert into sale_payments values
      ('p1', '${SHOP}', 'sale_cash', 60000, '2026-01-05', '2026-01-05T10:00:00Z');
    insert into customer_ledger values
      ('l1', '${SHOP}', 'collection', 3000, '2026-01-25', '2026-01-25T10:00:00Z');
    insert into supplier_ledger values
      ('g1', '${SHOP}', 'payment', 4000, '2026-01-28', '2026-01-28T10:00:00Z');
    insert into expenses values
      ('e1', '${SHOP}', 15000, 5000, '2026-02-03T10:00:00Z', '2026-01-07',
       '2026-01-07T10:00:00Z'),
      ('e2', '${SHOP}', 2000, 0, null, '2026-01-09', '2026-01-09T10:00:00Z');
    insert into products values ('pr1', 'kg', 100);
    insert into waste_logs values
      ('w1', '${SHOP}', 'pr1', 3, 'kg', '2026-01-10', '2026-01-10T10:00:00Z');
    insert into sales values
      ('s1', '${SHOP}', 'final', 60000, 0, null, '2026-01-05', '2026-01-05T10:00:00Z'),
      ('s2', '${SHOP}', 'void', 2000, 2000, '2026-02-04T10:00:00Z', '2025-12-31',
       '2025-12-31T10:00:00Z'),
      ('s3', '${SHOP}', 'final', 7000, 0, null, '2026-02-30', '2026-02-30T10:00:00Z');
    insert into purchases values
      ('b1', '${SHOP}', 'final', 70000, '2026-01-07', '2026-01-07T10:00:00Z');
  `);
});

describe('تنفيذ SQL التقارير على قاعدة حقيقية', () => {
  it('حركة الكاش بتتنفذ وبترجع الأنواع الصح', async () => {
    const rows = await readCashFlow(SHOP, '2026-01-01', '2026-01-31', TODAY, adapter());
    expect(rows.map((row) => `${row.kind}:${row.direction}:${row.amount}`).sort()).toEqual([
      'collection:in:3000',
      'expense:out:15000',
      'expense:out:2000',
      'sale_payment:in:60000',
      'supplier_payment:out:4000',
    ]);
  });

  it('الصف المستحيل (2026-02-30) بيتستبعد ومحدش بيتحسب', async () => {
    const feb = await readSalesRows(SHOP, '2026-02-01', '2026-02-28', TODAY, adapter());
    expect(feb).toEqual([]);
    const bad = await readBadDates(SHOP, '2026-02-01', '2026-02-28', TODAY, adapter());
    expect(bad).toBe(1);
  });

  it('المصروفات: الرد بيقلّل شهر المصروف', async () => {
    const rows = await readExpenseRows(SHOP, '2026-01-01', '2026-01-31', TODAY, adapter());
    expect(rows.reduce((sum, row) => sum + row.amount - row.refundAmount, 0)).toBe(12000);
  });

  it('تعديلات واردة: الفاتورة الملغية بسالب والرد بموجب', async () => {
    const retro = await readRetroAdjustments(SHOP, '2026-02-01', '2026-02-28', adapter());
    expect(retro).toEqual({ count: 2, amount: 3000 });
  });

  it('الهالك: الكمية والقيمة بوحدة الصنف', async () => {
    const waste = await readWaste(SHOP, '2026-01-01', '2026-01-31', TODAY, adapter());
    expect(waste).toEqual({ qty: 3, value: 300 });
  });
});
