import { describe, expect, it } from 'vitest';
import {
  UNTRACKED_VERSION_NOTE,
  buildErrorExport,
  errorExportFileName,
} from '../../src/infra/error-export';
import { APP_VERSION, formatDateTime } from '../../src/infra/version';
import type { LogRow } from '../../src/infra/logger';

/** سجل فيه قديم (قبل تتبّع الإصدار) وجديد (بإصدار)، وصف في طابور الرفع. */
const local: LogRow[] = [
  {
    id: 'a',
    at: '2026-12-24T20:05:00.000Z',
    level: 'error',
    area: 'customers',
    message: 'لم يتم تحميل كشف الحساب',
    stack: '',
  },
  {
    id: 'b',
    at: '2027-01-01T13:58:00.000Z',
    level: 'error',
    area: 'sale',
    message: 'انتهت مهلة حفظ الفاتورة',
    stack: 'Error: timeout',
    version: '0.1.0',
    build: '2027-01-01T09:12:00.000Z',
  },
];
const pending = [
  { id: 'c', at: '2026-12-31T10:00:00.000Z', area: 'sync', message: 'انقطاع', stack: '' },
];

const file = buildErrorExport({
  device: 'A1',
  local,
  pending,
  now: '2027-01-01T14:00:00.000Z',
  version: '0.1.0',
  build: '2027-01-01T09:12:00.000Z',
});

describe('ملف سجل الأخطاء (1 يناير 2027)', () => {
  it('بيشمل القديم والجديد، والأحدث أولًا', () => {
    expect(file.rows.map((row) => row.at)).toEqual([
      '2027-01-01T13:58:00.000Z',
      '2026-12-31T10:00:00.000Z',
      '2026-12-24T20:05:00.000Z',
    ]);
    expect(file.counts).toEqual({ device: 2, pending: 1, total: 3 });
  });

  it('الصف القديم معلَّم «قبل تتبّع الإصدار» بدل إصدار مخمَّن', () => {
    const old = file.rows.find((row) => row.at === '2026-12-24T20:05:00.000Z');
    expect(old?.version).toBeNull();
    expect(old?.version_note).toBe(UNTRACKED_VERSION_NOTE);
    const fresh = file.rows.find((row) => row.at === '2027-01-01T13:58:00.000Z');
    expect(fresh?.version).toBe('0.1.0');
    expect(fresh?.version_note).toBeUndefined();
  });

  it('كل صف معاه تاريخ ووقت مقروءين', () => {
    for (const row of file.rows) {
      expect(row.at_local).toBe(formatDateTime(row.at));
      expect(row.at_local).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    }
    expect(file.exported_at_local).toBe(formatDateTime('2027-01-01T14:00:00.000Z'));
  });

  it('بيعلّم مصدر كل صف: من الجهاز ولا في طابور الرفع', () => {
    expect(file.rows.filter((row) => row.source === 'device')).toHaveLength(2);
    expect(file.rows.filter((row) => row.source === 'pending-upload')).toHaveLength(1);
  });

  it('بياخد إصدار التطبيق ووقت البناء لو مش مبعوتين', () => {
    const auto = buildErrorExport({ device: 'A1', local: [], pending: [] });
    expect(auto.version).toBe(APP_VERSION);
    expect(auto.rows).toEqual([]);
  });

  it('اسم الملف فيه الإصدار والتاريخ عشان ما يدوسش على ملف قديم', () => {
    expect(errorExportFileName('0.1.0', '2027-01-01T14:05:00.000Z')).toMatch(
      /^tally-errors-0\.1\.0-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}\.json$/,
    );
  });
});
