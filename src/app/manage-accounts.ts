/**
 * نداء Edge Function إدارة الحسابات (المرحلة 1، بند 6 — خطة 7.8).
 * المفتاح الإداري مش هنا: الدالة بتتحقق من توكن الجلسة بنفسها.
 */
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../data/supabase';
import type { Messages } from '../i18n/ar';

export type ManageAction =
  'list' | 'create' | 'set_password' | 'reset_pin' | 'disable' | 'enable' | 'remove';

export interface ManagedMember {
  id: string;
  user_id: string;
  display_name: string;
  role: string;
  status: string;
  email: string;
}

export interface ManageResponse {
  status?: string;
  reason?: string;
  members?: ManagedMember[];
  member?: ManagedMember;
  user_id?: string;
  password?: string;
}

export type ManageOutcome = 'ok' | 'rejected' | 'retry';

export interface ManageCallResult {
  outcome: ManageOutcome;
  reason: string;
  data: ManageResponse | null;
}

/** قراءة رد الدالة: ok / rejected برسالة / retry (شبكة أو رد غير متوقع). */
export function interpretManageResponse(
  data: ManageResponse | null,
  failed: boolean,
): ManageCallResult {
  if (failed) return { outcome: 'retry', reason: 'network', data: null };
  if (data?.status === 'ok') return { outcome: 'ok', reason: '', data };
  if (data?.status === 'rejected') {
    return { outcome: 'rejected', reason: data.reason ?? 'unknown', data };
  }
  // الدالة بترد 500 بجسم {status:'error', reason} لما الحاجة نفسها واقعة. السبب
  // وصل فعلًا، فما ينفعش يتحوّل لـ«مفيش نت»: لازم يبان للمالك بنصه.
  if (data?.status === 'error') {
    return { outcome: 'rejected', reason: data.reason ?? 'server_error', data };
  }
  return { outcome: 'retry', reason: 'unknown-response', data: null };
}

function asManageResponse(data: unknown): ManageResponse | null {
  return data && typeof data === 'object' ? (data as ManageResponse) : null;
}

/**
 * جسم الرد اللي جوّه FunctionsHttpError. `functions.invoke` بيرمي جسم أي رد
 * مش 2xx ويرجّع `data = null` + `error` بس، والجسم الحقيقي في `error.context`.
 * من غير قراءته، 401 (الجلسة انتهت) و500 (خطأ سيرفر) كانوا بيظهروا كـ«مفيش نت».
 */
export async function readErrorBody(error: unknown): Promise<ManageResponse | null> {
  if (!(error instanceof FunctionsHttpError)) return null;
  const response = error.context as Response | undefined;
  if (!response || typeof response.json !== 'function') return null;
  try {
    return asManageResponse(await response.json());
  } catch {
    return null;
  }
}

/** أكواد رفض الدالة — النص العربي في i18n. */
export const MANAGE_REJECTION_KEYS: Record<string, keyof Messages> = {
  owner_only: 'manageRejectOwnerOnly',
  target_not_found: 'manageRejectTargetNotFound',
  target_not_cashier: 'manageRejectTargetNotCashier',
  target_is_self: 'manageRejectTargetIsSelf',
  bad_email: 'manageRejectBadEmail',
  bad_name: 'manageRejectBadName',
  bad_password: 'manageRejectBadPassword',
  duplicate_email: 'manageRejectDuplicateEmail',
  orphan_user: 'manageRejectOrphanUser',
  no_session: 'manageRejectNoSession',
  not_configured: 'manageRejectNotConfigured',
  server_error: 'manageRejectServerError',
  bad_action: 'manageRejectUnknown',
  bad_method: 'manageRejectUnknown',
};

export function manageRejectionKey(reason: string): keyof Messages {
  return MANAGE_REJECTION_KEYS[reason] ?? 'manageRejectUnknown';
}

export async function callManage(
  action: ManageAction,
  payload: Record<string, unknown> = {},
): Promise<ManageCallResult> {
  if (!supabase) return { outcome: 'retry', reason: 'not-configured', data: null };
  const { data, error } = await supabase.functions.invoke('manage-accounts', {
    body: { action, ...payload },
  });
  const parsed = asManageResponse(data) ?? (await readErrorBody(error));
  return interpretManageResponse(parsed, error !== null && parsed === null);
}
