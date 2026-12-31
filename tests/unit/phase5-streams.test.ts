import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * حراس استريمات المرحلة 5 السبعة (جولة الفحص الخارجي، متوسط-13 عند GLM).
 *
 * الاستريم هو الفرض الحقيقي على الجهاز: النسخ المباشر مش بيطبق RLS، فلو شرط
 * الصلاحية اتشال أو الأقواس اتحلت، كاشير غير ممنوح ينزّل صفوف الموردين
 * والمصروفات على جهازه من غير ما أي اختبار تاني يلاحظ.
 */
const yaml = readFileSync('powersync/sync-streams.yaml', 'utf8');

function streamBlock(name: string): string {
  const lines = yaml.split('\n');
  const start = lines.findIndex((line) => line === `  ${name}:`);
  expect(start, `الاستريم ${name} مش موجود`).toBeGreaterThan(-1);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^ {2}\w+:/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
}

const PHASE5: { stream: string; action: string }[] = [
  { stream: 'suppliers', action: 'manage_suppliers_purchases' },
  { stream: 'purchases', action: 'manage_suppliers_purchases' },
  { stream: 'supplier_payments', action: 'manage_suppliers_purchases' },
  { stream: 'supplier_ledger', action: 'manage_suppliers_purchases' },
  { stream: 'expenses', action: 'manage_expenses' },
  { stream: 'expense_categories', action: 'manage_expenses' },
  { stream: 'waste_logs', action: 'manage_products' },
];

describe('استريمات المرحلة 5', () => {
  for (const { stream, action } of PHASE5) {
    it(`${stream}: عضوية نشطة + صلاحية ${action} أو مالك`, () => {
      const block = streamBlock(stream);
      expect(block).toContain('user_id = auth.user_id() AND active = true AND removed_at IS NULL');
      expect(block).toContain(`action = '${action}' AND allowed = true`);
      expect(block).toContain("role = 'owner'");
      // الفرعان متلفّفين بأقواس صريحة: `A AND B OR C` كانت بتعتمد على أسبقية
      // العوامل، وأي إضافة شرط بعدها كانت بتغيّر المعنى في صمت.
      expect(block).toContain('AND (shop_id IN (SELECT shop_id FROM cashier_permissions');
    });

    it(`${stream}: استعلام واحد بس على الجدول نفسه`, () => {
      const block = streamBlock(stream);
      expect(block.match(/SELECT \* FROM/g)?.length).toBe(1);
    });
  }

  it('سجل المراجعات: مرآة سياسة 0064 — صلاحية منطقة نوع الكيان مع صف الكاتب', () => {
    const block = streamBlock('entity_revisions');
    expect(block).toContain("role = 'owner'");
    // كل نوع مرحلة 5 ليه فرعه: نوع الكيان + صلاحية منطقته + صفوف اللي كتبها.
    expect(block).toContain(
      "entity_type = 'purchase' AND shop_id IN (SELECT shop_id FROM cashier_permissions WHERE action = 'manage_suppliers_purchases'",
    );
    expect(block).toContain(
      "entity_type = 'expense' AND shop_id IN (SELECT shop_id FROM cashier_permissions WHERE action = 'manage_expenses'",
    );
    expect(block).toContain(
      "entity_type = 'waste' AND shop_id IN (SELECT shop_id FROM cashier_permissions WHERE action = 'manage_products'",
    );
    // أنواع المراحل السابقة مالك-بس: مفيش فرع ليها في الاستريم.
    expect(block).not.toContain("entity_type = 'customer'");
  });
});
