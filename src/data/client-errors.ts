/**
 * أخطاء الكلاينت (خطة المرحلة 7، بند 6) — الطابور المحلي والرفع.
 *
 * الرفع بيمر على دالة واحدة على السيرفر (`submit_client_errors`)، وهي اللي
 * بتشتق المحل والمستخدم من الجلسة، وبتنقّي المحتوى تاني، وبتحسب الحدود.
 * هنا بنعمل اللي قبلها: بنخزّن الخطأ محليًا (محدود، ومنقّى قبل التخزين عشان
 * الـlocalStorage ما يبقاش مكان لبيانات حساسة)، وبنبعت الدفعات.
 *
 * الطابور بيقف عند 50 صف: بعد كده بنرمي الأقدم، والتنبيه في الشاشة بيقول
 * للمستخدم إن فيه أخطاء مستنية. مفيش فقدان لآخر الأخطاء — الأحدث هو اللي بيفضل.
 */
import { limits } from '../infra/config';
import { describe, redactSecrets } from '../infra/logger';
import { readDeviceCode } from './repos/device';
import { supabase } from './supabase';

export const CLIENT_ERROR_QUEUE_MAX = 50;
export const CLIENT_ERROR_BATCH_MAX = 20;

const STORAGE_KEY = 'tally.client_errors.v1';

/** الصف زي ما بيروح للسيرفر — نفس أسماء المفاتيح في allowlist الدالة. */
export interface QueuedClientError {
  id: string;
  device_code: string;
  area: string;
  message: string;
  stack: string;
  at: string;
}

/** نتيجة الرفع: كل الحالات اللي الشاشة بتفرّق بينها. */
export type FlushOutcome =
  | { status: 'idle'; sent: number; pending: number }
  | { status: 'offline'; sent: number; pending: number }
  | { status: 'sent'; sent: number; pending: number }
  | { status: 'rate_limited'; sent: number; pending: number }
  | { status: 'error'; sent: number; pending: number };

/** نتيجة الدالة على السيرفر (شوف 0090). */
export interface SubmitResult {
  status: 'ok' | 'rate_limited';
  inserted: number;
  invalid: number;
  limited: number;
}

export type Submitter = (batch: QueuedClientError[]) => Promise<SubmitResult>;

/**
 * نفس تنقية السيرفر (0090) على الجهاز: الصف بيتخزن في `localStorage`، وبيانات
 * العميل ما تستاهلش تتحفظ هناك حتى لو السيرفر بينقّيها كمان.
 */
const SCRUB: [RegExp, string][] = [
  [/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[token]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\+?[0-9][0-9 ()-]{6,}[0-9]/g, '[number]'],
  [/[0-9]{6,}/g, '[number]'],
];

export function scrubContent(text: string): string {
  return SCRUB.reduce((acc, [pattern, replace]) => acc.replace(pattern, replace), text);
}

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `ce-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isQueued(value: unknown): value is QueuedClientError {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Record<keyof QueuedClientError, unknown>>;
  return (
    typeof row.id === 'string' &&
    typeof row.device_code === 'string' &&
    typeof row.area === 'string' &&
    typeof row.message === 'string' &&
    typeof row.stack === 'string' &&
    typeof row.at === 'string'
  );
}

export function readQueue(): QueuedClientError[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // التخزين ممكن يكون قديم أو متلاعب فيه: بناخد الصفوف اللي شكلها صح بس.
    return parsed.filter(isQueued).slice(0, CLIENT_ERROR_QUEUE_MAX);
  } catch {
    return [];
  }
}

function writeQueue(rows: QueuedClientError[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, CLIENT_ERROR_QUEUE_MAX)));
  } catch {
    /* التخزين ممكن يكون ممتلئ أو ممنوع — اللوج ما يوقفش التطبيق */
  }
}

/**
 * بيدخل خطأ في الطابور. الرسالة والـstack بيتنقّوا هنا كمان (مش على السيرفر بس):
 * الصف بيتخزن على الجهاز، وبيانات العميل ما تستاهلش تتحفظ في `localStorage`.
 */
export function queueClientError(area: string, error: unknown): QueuedClientError {
  const { message, stack } = describe(error);
  const row: QueuedClientError = {
    id: newId(),
    device_code: readDeviceCode(),
    area: area.slice(0, 100),
    message: scrubContent(redactSecrets(message)).slice(0, limits.errorMessageMax),
    stack: scrubContent(redactSecrets(stack)).slice(0, limits.errorStackMax),
    at: new Date().toISOString(),
  };
  // الأحدث في الآخر: الرفع بياخد من الأول، والقطع بيرمي الأقدم.
  const rows = [...readQueue(), row].slice(-CLIENT_ERROR_QUEUE_MAX);
  writeQueue(rows);
  return row;
}

export function pendingClientErrors(): number {
  return readQueue().length;
}

export function clearClientErrorQueue(): void {
  writeQueue([]);
}

/** الرفع الافتراضي: الدالة على السيرفر، مش `insert` مباشر (0090). */
async function submitToServer(batch: QueuedClientError[]): Promise<SubmitResult> {
  if (!supabase) throw new Error('offline');
  const { data, error } = await supabase.rpc('submit_client_errors', { p_batch: batch });
  if (error) throw error;
  const result = data as Partial<SubmitResult> | null;
  return {
    status: result?.status === 'rate_limited' ? 'rate_limited' : 'ok',
    inserted: Number(result?.inserted ?? 0),
    invalid: Number(result?.invalid ?? 0),
    limited: Number(result?.limited ?? 0),
  };
}

/**
 * بيبعت دفعة واحدة (20 صف كحد أقصى) وبيشيل اللي اترفع أو اترفض.
 *
 * اللي بيتبعت ومش بيرجع في العدّين (`inserted` + `invalid`) هو اللي اتصاد بالحد
 * اليومي، وبيفضل في الطابور لحد بكره — مش بيترمي.
 */
export async function flushClientErrors(submit: Submitter = submitToServer): Promise<FlushOutcome> {
  const rows = readQueue();
  if (rows.length === 0) return { status: 'idle', sent: 0, pending: 0 };
  if (!supabase && submit === submitToServer) {
    return { status: 'offline', sent: 0, pending: rows.length };
  }

  const batch = rows.slice(0, CLIENT_ERROR_BATCH_MAX);
  let result: SubmitResult;
  try {
    result = await submit(batch);
  } catch {
    // شبكة أو جلسة منتهية: الطابور زي ما هو، والمحاولة الجاية بتبعت تاني.
    return { status: 'offline', sent: 0, pending: rows.length };
  }

  const settled = Math.min(result.inserted + result.invalid, batch.length);
  const rest = rows.slice(settled);
  writeQueue(rest);
  return {
    status: result.status === 'rate_limited' ? 'rate_limited' : 'sent',
    sent: settled,
    pending: rest.length,
  };
}
