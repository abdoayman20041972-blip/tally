import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OperationsSections } from '../../src/features/operations/OperationsSections';
import { groupOperations, type OperationRow } from '../../src/domain/op-log-group';
import { ar } from '../../src/i18n/ar';
import { formatOperationTime } from '../../src/features/operations/operation-time';

/**
 * شاشة «سجل العمليات»: قسم لكل كاشير باسمه وعملياته، والحالة الفاضية لما
 * `op_log` تبقى فاضية (وده الوضع الحقيقي دلوقتي: مفيش بيع بيكتب فيها قبل
 * المرحلة 2).
 */
const ROWS: OperationRow[] = [
  {
    id: 'op-1',
    at: '2026-12-23T20:10:00.000Z',
    by: 'user-b',
    kind: 'update_setting',
    summary: 'إعداد: shop_name',
    by_name: 'كاشير 2',
  },
  {
    id: 'op-2',
    at: '2026-12-23T19:05:00.000Z',
    by: 'user-a',
    kind: 'rename_device',
    summary: 'اسم الجهاز A1: الجهاز الأول',
    by_name: 'كاشير 1',
  },
];

function render(sections: ReturnType<typeof groupOperations>): string {
  return renderToStaticMarkup(createElement(OperationsSections, { sections }));
}

describe('عرض سجل العمليات', () => {
  it('بيظهر اليوم والشهر والوقت بنفس تنسيق العملية', () => {
    const at = new Date(2026, 11, 24, 22, 40).toISOString();
    const html = render(groupOperations([{ ...ROWS[0]!, at }]));

    expect(html).toContain(formatOperationTime(at));
  });

  it('الحالة الفاضية: نص واضح وسبب، ومن غير أقسام', () => {
    const html = render([]);
    expect(html).toContain(ar.operationsEmpty);
    // 30 ديسمبر: الجملة التوضيحية تحت العنوان اتشالت بقرار المستخدم.
    expect(html).not.toContain(ar.operationsEmptyHint);
    expect(html).not.toContain('card__title');
    expect(html).not.toContain('list__row');
  });

  it('قسم لكل كاشير باسمه', () => {
    const html = render(groupOperations(ROWS));
    expect(html.match(/card__title/g) ?? []).toHaveLength(2);
    expect(html).toContain('كاشير 1');
    expect(html).toContain('كاشير 2');
  });

  it('عمليات كل كاشير تحت اسمه، والأحدث الأول', () => {
    const html = render(groupOperations(ROWS));
    expect(html.indexOf('كاشير 2')).toBeLessThan(html.indexOf('إعداد: shop_name'));
    expect(html.indexOf('كاشير 1')).toBeLessThan(html.indexOf('اسم الجهاز A1'));
  });

  it('اسم مش متزامن بيتعرض باسم بديل', () => {
    const html = render(groupOperations([{ ...ROWS[1]!, by_name: null }]));
    expect(html).toContain(ar.operationsUnknownMember);
  });

  it('العملية من غير وصف بتتعرض بنص بديل', () => {
    const html = render(groupOperations([{ ...ROWS[1]!, summary: null }]));
    expect(html).toContain(ar.operationsNoSummary);
  });
});
