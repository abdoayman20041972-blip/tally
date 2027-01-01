/**
 * logger (خطة 13.2): سجل أخطاء محلي بس، آخر 500 صف، بدون أي بيانات محل أو PIN أو باسورد.
 * التخزين localStorage في المرحلة 0؛ في المرحلة 2 بينتقل لجدول error_log المحلي.
 */
import { limits } from './config';
import { APP_VERSION, BUILD_TIME } from './version';

export type LogLevel = 'error' | 'warn' | 'info';

export interface LogRow {
  id: string;
  at: string;
  level: LogLevel;
  area: string;
  message: string;
  stack: string;
  /**
   * إصدار التطبيق اللي حصل فيه الخطأ (1 يناير 2027). اختياري لأن الصفوف
   * المسجّلة قبل ما نبدأ نتتبّع الإصدار مالهاش القيمة دي، والتصدير بيكتب معاها
   * «قبل تتبّع الإصدار» بدل ما يخمّن.
   */
  version?: string;
  /** وقت بناء الإصدار اللي حصل فيه الخطأ. */
  build?: string;
}

const STORAGE_KEY = 'tally.error_log.v1';

/**
 * أي مفتاح حساس بيتشال قبل التسجيل.
 * «code» مش هنا بقصد: أكواد Postgres التشخيصية (23505، 42501) هي أهم حاجة في السجل.
 */
const SECRET_KEYS = [
  'password',
  'pass',
  'pin',
  'token',
  'secret',
  'apikey',
  'api_key',
  'key',
  'otp',
];

/** أنماط التوكنات في النص الحر — رسالة خطأ ممكن تحتوي توكن كامل. */
const SECRET_PATTERNS: { pattern: RegExp; replace: string }[] = [
  {
    pattern: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g,
    replace: '[redacted-jwt]',
  },
  { pattern: /\bsb_(?:publishable|secret)_[A-Za-z0-9_-]{8,}/g, replace: '[redacted-key]' },
  { pattern: /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi, replace: 'Bearer [redacted]' },
  {
    pattern:
      /\b(access_token|refresh_token|apikey|api_key|token|password|secret|pin|key)=([^&\s"']{3,})/gi,
    replace: '$1=[redacted]',
  },
];

/** بينضّف التوكنات من نص حر (رسالة أو stack) قبل أي تخزين أو تصدير. */
export function redactSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, { pattern, replace }) => acc.replace(pattern, replace), text);
}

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
      message: sanitize(redactSecrets(error.message || error.name), limits.errorMessageMax),
      stack: sanitize(redactSecrets(error.stack ?? ''), limits.errorStackMax),
    };
  }
  if (typeof error === 'string') {
    return { message: sanitize(redactSecrets(error), limits.errorMessageMax), stack: '' };
  }
  let json = '';
  try {
    json = JSON.stringify(error, (key, value) =>
      SECRET_KEYS.some((secret) => key.toLowerCase().includes(secret)) ? '[redacted]' : value,
    );
  } catch {
    json = String(error);
  }
  return { message: sanitize(redactSecrets(json) || 'unknown', limits.errorMessageMax), stack: '' };
}

const LEVELS: LogLevel[] = ['error', 'warn', 'info'];

function isLogRow(value: unknown): value is LogRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Record<keyof LogRow, unknown>>;
  return (
    typeof row.id === 'string' &&
    typeof row.at === 'string' &&
    typeof row.area === 'string' &&
    typeof row.message === 'string' &&
    typeof row.stack === 'string' &&
    LEVELS.includes(row.level as LogLevel)
  );
}

export function readLog(): LogRow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return [];
    // التخزين ممكن يكون قديم أو متلاعب فيه: بناخد الصفوف اللي شكلها صح بس،
    // وبنمرّر التنضيف تاني عشان الصفوف القديمة اللي اتسجلت قبل الإصلاح.
    return rows.filter(isLogRow).map((row) => ({
      ...row,
      message: redactSecrets(row.message),
      stack: redactSecrets(row.stack),
    }));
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

/**
 * مستقبِل الأخطاء: `src/data/client-errors.ts` بيسجّل نفسه هنا عشان أي خطأ
 * مستوى `error` يدخل طابور الرفع من غير ما الـlogger يعرف حاجة عن الشبكة
 * (ولو عرف، هيبقى فيه استيراد دائري بين infra وdata).
 */
export type ErrorSink = (row: LogRow) => void;
let sink: ErrorSink | null = null;

export function setErrorSink(next: ErrorSink | null): void {
  sink = next;
}

export function log(level: LogLevel, area: string, error: unknown): LogRow {
  const { message, stack } = describe(error);
  const row: LogRow = {
    id: newId(),
    at: new Date().toISOString(),
    level,
    area,
    message,
    stack,
    version: APP_VERSION,
    build: BUILD_TIME,
  };
  const rows = [row, ...readLog()].slice(0, limits.errorLogRows);
  writeLog(rows);
  if (level === 'error' && sink) {
    // الطابور ما يوقفش التطبيق لو التخزين اتملى أو اتمنع.
    try {
      sink(row);
    } catch {
      /* ignore */
    }
  }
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
