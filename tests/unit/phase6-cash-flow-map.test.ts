import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CASH_FLOW_SQL } from '../../src/data/repos/report-data';

/**
 * خريطة الكاش (قسم 2 من الخطة): مصدر واحد للكاش. الملف ده بيقارن استعلام
 * الجهاز (`CASH_FLOW_SQL`) بالـview اللي على السيرفر (`0070`)، فأي نوع أو
 * إشارة بتتغير في ناحية لوحدها بترجع حمرا بدل ما الأرقام تختلف بين الجهاز
 * والسيرفر بصمت.
 */
const migration = fs.readFileSync(
  path.resolve('supabase/migrations/0070_phase6_reports.sql'),
  'utf8',
);

const PAIR =
  /'([a-z_]+)'(?:::text)?(?:\s+as\s+kind)?\s*,\s*'([a-z_]+)'(?:::text)?(?:\s+as\s+direction)?/gi;

function pairs(sql: string): string[] {
  const out = new Set<string>();
  for (const match of sql.matchAll(PAIR)) {
    const direction = match[2] as string;
    if (direction === 'in' || direction === 'out') out.add(`${match[1]}:${direction}`);
  }
  return [...out].sort();
}

const viewStart = migration.indexOf('create or replace view public.cash_flow');
const viewBody = migration.slice(viewStart, migration.indexOf('-- ---------- (5)'));

describe('خريطة cash_flow (بند 1 و2)', () => {
  it('نفس الأنواع والإشارات في السيرفر والجهاز', () => {
    const server = pairs(viewBody);
    const client = pairs(CASH_FLOW_SQL);
    expect(server).toEqual(client);
    expect(server).toEqual(
      [
        'collection:in',
        'collection_void:out',
        'expense:out',
        'expense_void:in',
        'refund:out',
        'sale_payment:in',
        'supplier_payment:out',
        'supplier_payment_void:in',
      ].sort(),
    );
  });

  it('إلغاء المصروف: الأصل بتاريخ الدفع والرد بتاريخ الإلغاء', () => {
    // الصف الأصلي مالوش شرط على voided_at (ملاحظة ملحق البنود المفتوحة).
    expect(viewBody).toMatch(/select e\.shop_id, e\.business_date, 'expense'/);
    expect(viewBody).toMatch(/voided_at at time zone 'Africa\/Cairo'/);
    expect(viewBody).toMatch(/e\.voided_at is not null and e\.refund_amount > 0/);
  });

  it('الكاش كله من الـview: مفيش تقرير بيجمع من الجداول مباشرة', () => {
    const reports = [
      path.resolve('src/data/repos/report-data.ts'),
      path.resolve('src/features/reports/reports-source.ts'),
    ];
    for (const file of reports) {
      const source = fs.readFileSync(file, 'utf8');
      // ممنوع SUM على sale_payments/supplier_ledger/customer_ledger في ملف التقارير.
      expect(source).not.toMatch(/SUM\([^)]*\)[^`]*FROM sale_payments/i);
    }
  });
});
