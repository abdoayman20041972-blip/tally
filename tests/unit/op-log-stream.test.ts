import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * الفرض على السيرفر (0028): استريم `op_log` لازم يفلتر بالصلاحية، مش بالدور
 * بس. الكاشير من غير منح ما ينزلوش أي صف لم عضو تاني على الجهاز — والفلتر
 * ده هو اللي بيعمل كده، لأن النسخ المباشر مش بيطبق RLS.
 *
 * الاختبار بيحرس النص المنشور: لو حد شال شرط `can_view_all_logs` أو رجّع
 * `scope = 'shared'`، بيرجع هنا قبل النشر.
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

describe('استريم سجل العمليات', () => {
  it('بيفلتر بصلاحية رؤية سجلات الآخرين', () => {
    const block = streamBlock('op_log');
    expect(block).toContain('can_view_all_logs = true');
  });

  it('وبيفضل فيه شرط صاحب العملية والمالك', () => {
    const block = streamBlock('op_log');
    expect(block).toContain('"by" = auth.user_id()');
    expect(block).toContain("role = 'owner'");
  });

  it('ومفيش رجوع لفلتر «المشترك» القديم', () => {
    expect(streamBlock('op_log')).not.toContain("scope = 'shared'");
  });

  it('استريم الأعضاء بينزّل صفوف الزمايل للممنوح', () => {
    expect(streamBlock('members')).toContain('can_view_all_logs = true');
  });
});
