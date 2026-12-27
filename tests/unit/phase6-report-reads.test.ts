import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  readCashFlow,
  readDebts,
  readRetroAdjustments,
  readWaste,
} from '../../src/data/repos/report-data';
import {
  readCreditRows,
  readExpenseRows,
  readPurchaseRows,
  readSalesRows,
} from '../../src/data/repos/report-totals';
import { readBadDates } from '../../src/data/repos/report-dates';

/**
 * عقد قراءات التقارير (بند 0): كل قراءة بتدخل الحساب لازم تستبعد الصف الشاذ
 * وتفلتر المحل والمدى. الاختبار بيمسك الـSQL اللي بيوصل للقاعدة، فأي دالة جديدة
 * أو تعديل بينسى الشرط بيرجع أحمر هنا — من غير قاعدة حقيقية.
 */
const captured: { sql: string; params: unknown[] }[] = [];

function fakeDb(rows: unknown[] = []) {
  return {
    async getAll<T>(sql: string, params: unknown[]): Promise<T[]> {
      captured.push({ sql, params });
      return rows as T[];
    },
  };
}

async function capture(run: (db: ReturnType<typeof fakeDb>) => Promise<unknown>): Promise<string> {
  captured.length = 0;
  await run(fakeDb());
  return captured.map((entry) => entry.sql).join('\n');
}

const READS: [string, (db: ReturnType<typeof fakeDb>) => Promise<unknown>][] = [
  ['readSalesRows', (db) => readSalesRows('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readCreditRows', (db) => readCreditRows('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readPurchaseRows', (db) => readPurchaseRows('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readExpenseRows', (db) => readExpenseRows('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readCashFlow', (db) => readCashFlow('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readWaste', (db) => readWaste('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
  ['readBadDates', (db) => readBadDates('s', '2026-01-01', '2026-01-31', '2026-02-01', db)],
];

describe('قراءات التقارير بتستبعد الشاذ (بند 0 وقرار 7)', () => {
  for (const [name, run] of READS) {
    it(`${name}: بيستبعد الصف الشاذ ويفلتر المحل`, async () => {
      const sql = await capture(run);
      expect(sql).toContain('shop_id = ?');
      expect(sql).toMatch(/business_date > \?|substr\(.*business_date/);
    });
  }

  it('readCashFlow: تحويل تاريخ الإلغاء بإزاحة القاهرة مش localtime', async () => {
    const sql = await capture((db) =>
      readCashFlow('s', '2026-01-01', '2026-01-31', '2026-02-01', db),
    );
    expect(sql).toContain('date(voided_at, ?)');
    // `localtime` فضل على `created_at` (يوم التسجيل على جهاز في القاهرة)، لكن
    // مش على `voided_at` — ده بيتحوّل بإزاحة القاهرة صريحة.
    expect(sql).not.toContain("date(voided_at, 'localtime')");
  });

  it('readRetroAdjustments: مبلغ الرد بإشارة موجبة والمبيعات بسالب', async () => {
    captured.length = 0;
    const retro = await readRetroAdjustments(
      's',
      '2026-02-01',
      '2026-02-28',
      fakeDb([{ cnt: 2, sales_total: 2000, refund_total: 5000 }]),
    );
    const sql = captured[0]?.sql ?? '';
    expect(sql).toContain('refund_amount');
    expect(sql).toContain("status = 'void'");
    expect(sql).toContain('business_date < ?');
    // 5,000 رد مصروف − 2,000 فاتورة ملغية = +3,000 على الشهر الأصلي.
    expect(retro).toEqual({ count: 2, amount: 3000 });
  });

  it('readDebts: مستحق الموردين بتاريخ الحساب', async () => {
    const sql = await capture((db) => readDebts('s', '2026-02-01', db));
    expect(sql).toContain('business_date <= ?');
  });
});

describe('خريطة الكاش على السيرفر والجهاز', () => {
  const migration = fs.readFileSync(
    path.resolve('supabase/migrations/0070_phase6_reports.sql'),
    'utf8',
  );
  const viewStart = migration.indexOf('create or replace view public.cash_flow');
  const viewBody = migration.slice(viewStart, migration.indexOf('-- ---------- (5)'));

  it('الـview بيغطي نفس جداول الجهاز بالشروط', () => {
    for (const needle of [
      "'sale_cash'",
      "'edit_extra'",
      "'edit_refund'",
      "'void_refund'",
      "reason = 'collection'",
      "reason = 'collection_void'",
      "reason = 'payment'",
      "reason = 'payment_void'",
    ]) {
      expect(viewBody).toContain(needle);
    }
  });

  it('الرد بيتولّد من refund_amount مش من المبلغ الكامل', () => {
    expect(viewBody).toMatch(/refund_amount/);
    expect(viewBody).not.toMatch(/'expense_void', 'in', amount/);
  });
});
