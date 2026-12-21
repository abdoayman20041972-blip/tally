/**
 * logger (خطة 13.2): سجل أخطاء محلي بس، آخر 500 صف، بدون أي بيانات محل أو PIN أو باسورد.
 * التخزين localStorage في المرحلة 0؛ في المرحلة 2 بينتقل لجدول error_log المحلي.
 */
import { limits } from './config';

export type LogLevel = 'error' | 'warn' | 'info';

export interface LogRow {
  id: string;
  at: string;
  level: LogLevel;
  area: string;
  message: string;
  stack: string;
}

const STORAGE_KEY = 'tally.error_log.v1';

/** أي مفتاح حساس بيتشال قبل التسجيل. */
const SECRET_KEYS = ['password', 'pass', 'pin', 'token', 'secret', 'key', 'otp', 'code'];

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `log-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function sanitize(text: string, max: number): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

/** بيحوّل أي خطأ أو كائن لرسالة قصيرة آمنة. */
export function describe(error: unknown): { message: string; stack: string } {
  if (error instanceof Error) {
    return {
      message: sanitize(error.message || error.name, limits.errorMessageMax),
      stack: sanitize(error.stack ?? '', limits.errorStackMax),
    };
  }
  if (typeof error === 'string') {
    return { message: sanitize(error, limits.errorMessageMax), stack: '' };
  }
  let json = '';
  try {
    json = JSON.stringify(error, (key, value) =>
      SECRET_KEYS.some((secret) => key.toLowerCase().includes(secret)) ? '[redacted]' : value,
    );
  } catch {
    json = String(error);
  }
  return { message: sanitize(json || 'unknown', limits.errorMessageMax), stack: '' };
}

export function readLog(): LogRow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const rows: unknown = JSON.parse(raw);
    return Array.isArray(rows) ? (rows as LogRow[]) : [];
  } catch {
    return [];
  }
}

function writeLog(rows: LogRow[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, limits.errorLogRows)));
  } catch {
    /* التخزين ممكن يكون ممتلئ أو ممنوع — اللوج ما يوقفش التطبيق */
  }
}

export function log(level: LogLevel, area: string, error: unknown): LogRow {
  const { message, stack } = describe(error);
  const row: LogRow = { id: newId(), at: new Date().toISOString(), level, area, message, stack };
  const rows = [row, ...readLog()].slice(0, limits.errorLogRows);
  writeLog(rows);
  if (import.meta.env.DEV) {
    const line = `[${level}] ${area}: ${message}`;
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.info(line);
  }
  return row;
}

export const logError = (area: string, error: unknown): LogRow => log('error', area, error);
export const logWarn = (area: string, error: unknown): LogRow => log('warn', area, error);
export const logInfo = (area: string, error: unknown): LogRow => log('info', area, error);

export function clearLog(): void {
  writeLog([]);
}

/** بيرجّع الأخطاء كـ JSON للتصدير (زر «صدّر» في شاشة سجل الأخطاء). */
export function exportLog(): string {
  return JSON.stringify(readLog(), null, 2);
}
