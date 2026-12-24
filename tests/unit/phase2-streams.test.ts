import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * الفرض على السيرفر للقراءة (بند ٣، 0030): سياسات RLS بتحمي PostgREST،
 * لكن النسخ المباشر في PowerSync مش بيطبق RLS — فالعزل بين المحلات لازم يكون
 * جوّه الاستريم نفسه.
 *
 * الملف ده بيحرس نص الاستريمات المنشور: لو حد شال شرط العضوية النشطة، أو فتح
 * `entity_revisions` لأي دور غير المالك، الاختبار بيرجع قبل النشر.
 *
 * اللي مش بيقيسه: السلوك الفعلي على جهاز. ده بيتأكد على جهاز مثبّت (شوف تقرير
 * البند ٣): صفوف `entity_revisions` ما بتنزلش للكاشير ولا في الجدول ولا في
 * `ps_untyped`، والجهاز القديم اللي مش عنده الجداول دي ما بيتحبسش.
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

/** عدد مرات ظهور نص في بلوك الاستريم. */
function occurrences(block: string, needle: string): number {
  return block.split(needle).length - 1;
}

describe('استريمات المرحلة ٢: الأصناف والعملاء والدفتر', () => {
  for (const name of ['products', 'customers', 'customer_ledger']) {
    it(`استريم ${name} موجود وبيقرا المحل بس`, () => {
      const block = streamBlock(name);
      expect(block).toContain('auto_subscribe: true');
      expect(block).toContain(`FROM ${name}`);
      expect(block).toContain('auth.user_id()');
    });

    it(`استريم ${name} بيشترط العضوية النشطة غير المشالة`, () => {
      const block = streamBlock(name);
      expect(block).toContain('active = true');
      expect(block).toContain('removed_at IS NULL');
      // كل subquery على shop_members لازم تكون بنفس الشرطين — مفيش فرع واحد
      // بيقرا من غيرهم.
      expect(occurrences(block, 'FROM shop_members')).toBe(1);
    });
  }
});

describe('استريم سجل المراجعات: المالك بس', () => {
  it('موجود وبيفلتر بدور المالك', () => {
    const block = streamBlock('entity_revisions');
    expect(block).toContain('FROM entity_revisions');
    expect(block).toContain("role = 'owner'");
  });

  it('الشرط: عضوية نشطة، ومالك أو صاحب الكيان (المرحلة 5)', () => {
    const block = streamBlock('entity_revisions');
    // المالك بيشوف الكل، والكاشير صفوفه هو — الشرط على معرّف الكيان مش على المحل.
    expect(occurrences(block, "role = 'owner'")).toBeGreaterThanOrEqual(1);
    expect(block).toContain('created_by = auth.user_id()');
    expect(block).not.toContain("role = 'cashier'");
    expect(block).not.toContain('can_view_all_logs');
  });

  it('وبيشترط العضوية النشطة غير المشالة كمان', () => {
    const block = streamBlock('entity_revisions');
    expect(block).toContain('active = true');
    expect(block).toContain('removed_at IS NULL');
  });
});
