/**
 * تحويل كتابات الجداول الإدارية (أجهزة/إعدادات/صلاحيات) لنداء `apply_operation`
 * (المرحلة 1، بند 3). كل الكتابة من الكلاينت بتعدي من الدالة دي على السيرفر —
 * مفيش PostgREST مباشر على الجداول دي.
 */
export const ADMIN_TABLE_KIND: Record<string, string> = {
  devices: 'rename_device',
  settings: 'update_setting',
  cashier_permissions: 'set_cashier_permission',
};

export function isAdminTable(table: string): boolean {
  return table in ADMIN_TABLE_KIND;
}

export interface AdminOpInput {
  table: string;
  id: string;
  opData: Record<string, unknown> | null | undefined;
}

/** قيمة الإعداد محليًا نص (jsonb على السيرفر) — بنحللها، وأي نص غلط بيترفض هنا. */
function parseSettingValue(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/** بيبني حمولة `apply_operation`، أو null لو العملية مش قابلة للتحويل. */
export function buildAdminPayload(
  input: AdminOpInput,
  opId: string,
  performedAt: string,
): Record<string, unknown> | null {
  const kind = ADMIN_TABLE_KIND[input.table];
  if (!kind) return null;
  const data = input.opData ?? {};

  if (kind === 'rename_device') {
    const code = typeof data.code === 'string' ? data.code : '';
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    if (!code || !name) return null;
    return { kind, op_id: opId, device_code: code, name, performed_at: performedAt };
  }

  if (kind === 'update_setting') {
    const key = typeof data.key === 'string' ? data.key : '';
    const value = parseSettingValue(data.value);
    if (!key || !value) return null;
    return { kind, op_id: opId, key, value, performed_at: performedAt };
  }

  const action = typeof data.action === 'string' ? data.action : '';
  if (!action) return null;
  return {
    kind,
    op_id: opId,
    action,
    allowed: data.allowed === 1 || data.allowed === true,
    performed_at: performedAt,
  };
}

export type ApplyOutcome = 'ok' | 'review' | 'rejected' | 'retry';

export interface ApplyResult {
  status?: string;
  reason?: string;
}

/**
 * قراءة رد `apply_operation`:
 * - applied → خلص.
 * - review → اتحفظت للمالك، والطابور بيكمّل (مش فشل).
 * - rejected → رفض نهائي برسالة وسبب، من غير إعادة.
 * - أي حاجة تانية → إعادة محاولة (شبكة/رد غير متوقع).
 */
export function interpretApplyResult(result: ApplyResult | null): {
  outcome: ApplyOutcome;
  reason: string;
} {
  const status = result?.status;
  const reason = result?.reason ?? '';
  if (status === 'applied') return { outcome: 'ok', reason };
  if (status === 'review') return { outcome: 'review', reason };
  if (status === 'rejected') return { outcome: 'rejected', reason };
  return { outcome: 'retry', reason: reason || 'unknown-response' };
}
