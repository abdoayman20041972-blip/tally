/**
 * ملف سجل الأخطاء (طلب المستخدم، 1 يناير 2027).
 *
 * الملف بيتصدّر كتنزيل واحد فيه القديم والجديد: كل صف بتاريخه ووقته، وبإصدار
 * التطبيق اللي حصل فيه. الصفوف القديمة اللي اتسجلت قبل ما نبدأ نكتب الإصدار
 * بتتعلّم «قبل تتبّع الإصدار» — ما بنخمّنش إصدار مش مسجّل.
 *
 * الموديول نقي (مفيش localStorage ولا DOM) عشان يتختبر من غير متصفح؛ القراءة
 * والتنزيل في `src/app/error-log-file.ts`.
 */
import type { LogRow } from './logger';
import { APP_VERSION, BUILD_TIME, formatDateTime } from './version';

export const UNTRACKED_VERSION_NOTE = 'سُجِّل قبل تتبّع الإصدار';

export interface PendingRow {
  id: string;
  area: string;
  message: string;
  stack: string;
  at: string;
}

export type ErrorSource = 'device' | 'pending-upload';

export interface ExportRow {
  at: string;
  at_local: string;
  version: string | null;
  version_note?: string;
  build: string | null;
  level: string;
  area: string;
  message: string;
  stack: string;
  source: ErrorSource;
}

export interface ErrorExport {
  app: string;
  version: string;
  build: string;
  exported_at: string;
  exported_at_local: string;
  device: string;
  counts: { device: number; pending: number; total: number };
  rows: ExportRow[];
}

export interface ExportInput {
  device: string;
  local: LogRow[];
  pending: PendingRow[];
  now?: string;
  version?: string;
  build?: string;
}

function deviceRow(row: LogRow): ExportRow {
  const version = row.version ?? null;
  return {
    at: row.at,
    at_local: formatDateTime(row.at),
    version,
    ...(version ? {} : { version_note: UNTRACKED_VERSION_NOTE }),
    build: row.build ?? null,
    level: row.level,
    area: row.area,
    message: row.message,
    stack: row.stack,
    source: 'device',
  };
}

function pendingRow(row: PendingRow): ExportRow {
  return {
    at: row.at,
    at_local: formatDateTime(row.at),
    version: null,
    version_note: UNTRACKED_VERSION_NOTE,
    build: null,
    level: 'error',
    area: row.area,
    message: row.message,
    stack: row.stack,
    source: 'pending-upload',
  };
}

/** بيبني الملف كامل: الأحدث أولًا، والصفوف القديمة والجديدة كلها. */
export function buildErrorExport(input: ExportInput): ErrorExport {
  const version = input.version ?? APP_VERSION;
  const build = input.build ?? BUILD_TIME;
  const now = input.now ?? new Date().toISOString();
  const rows = [...input.local.map(deviceRow), ...input.pending.map(pendingRow)].sort((a, b) =>
    a.at < b.at ? 1 : a.at > b.at ? -1 : 0,
  );
  return {
    app: 'Tally',
    version,
    build,
    exported_at: now,
    exported_at_local: formatDateTime(now),
    device: input.device,
    counts: { device: input.local.length, pending: input.pending.length, total: rows.length },
    rows,
  };
}

/** اسم الملف: الإصدار والتاريخ، عشان الملفات ما تدوسش على بعض. */
export function errorExportFileName(version: string, at: string): string {
  const stamp = formatDateTime(at).replace(' ', 'T').replace(':', '-');
  return `tally-errors-${version}-${stamp}.json`;
}
