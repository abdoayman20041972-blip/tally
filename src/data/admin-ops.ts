/**
 * تحويل كتابات الجداول الإدارية (أجهزة/إعدادات/صلاحيات) لنداء `apply_operation`
 * (المرحلة 1، بند 3). كل الكتابة من الكلاينت بتعدي من الدالة دي على السيرفر —
 * مفيش PostgREST مباشر على الجداول دي.
 */
export const ADMIN_TABLE_KIND: Record<string, string> = {
  devices: 'rename_device',
  settings: 'update_setting',
  cashier_permissions: 'set_cashier_permission',
  shop_members: 'set_member_log_access',
};

/**
 * PUT على `devices` = جهاز جديد (register)، وPATCH = تغيير اسم جهاز موجود.
 * `shop_members` بيتكتب بـPATCH بس (صلاحية سجل العمليات لكاشير موجود)؛ أي PUT
 * عليه بيرجع null فيروح «فشل رفعه» بدل ما يتحوّل لعملية غلط.
 */
export function adminKindFor(table: string, op: string): string | null {
  if (table === 'devices') return op === 'PUT' ? 'register_device' : 'rename_device';
  if (table === 'shop_members') return op === 'PATCH' ? 'set_member_log_access' : null;
  return ADMIN_TABLE_KIND[table] ?? null;
}

/**
 * PowerSync بيبعت في الـPATCH الأعمدة المتغيّرة بس، والحمولة محتاجة الصف كامل.
 * بنكمّل الناقص من الصف المحلي بدل ما نرفض العملية.
 */
export function mergeAdminData(
  opData: Record<string, unknown> | null | undefined,
  row: Record<string, unknown> | null,
): Record<string, unknown> {
  return { ...(row ?? {}), ...(opData ?? {}) };
}

export function isAdminTable(table: string): boolean {
  return table in ADMIN_TABLE_KIND;
}

export interface AdminOpInput {
  table: string;
  id: string;
  op: string;
  opData: Record<string, unknown> | null | undefined;
  /**
   * الأعمدة اللي اتغيّرت فعلًا (PATCH). بتفرّق بين تعديل صلاحية سجل العمليات
   * وأي كتابة تانية على `shop_members`.
   */
  changed?: string[];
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
  const kind = adminKindFor(input.table, input.op);
  if (!kind) return null;
  const data = input.opData ?? {};

  if (kind === 'register_device' || kind === 'rename_device') {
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

  if (kind === 'set_member_log_access') {
    // العمود الوحيد المسموح هو `can_view_all_logs`. أي عمود تاني في نفس العملية
    // معناه إن حد كتب على `shop_members` من مسار تاني — بنرفض بدل ما نضيّع الكتابة
    // بصمت (الصف كله بيتبعت من القاعدة المحلية في PATCH).
    const changed = input.changed ?? Object.keys(data);
    const extra = changed.filter((column) => column !== 'can_view_all_logs');
    if (extra.length > 0) return null;
    const memberId = typeof data.id === 'string' ? data.id : input.id;
    if (!memberId) return null;
    return {
      kind,
      op_id: opId,
      member_id: memberId,
      allowed: data.can_view_all_logs === 1 || data.can_view_all_logs === true,
      performed_at: performedAt,
    };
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

/** أكواد الرفض اللي بترجع من السيرفر — النص العربي في i18n. */
export const REJECTION_KEYS: Record<string, string> = {
  owner_only: 'rejectOwnerOnly',
  bad_allowed: 'rejectBadAllowed',
  bad_setting: 'rejectBadSetting',
  bad_setting_value: 'rejectBadSettingValue',
  bad_device: 'rejectBadDevice',
  device_code_taken: 'rejectDeviceCodeTaken',
  device_not_found: 'rejectDeviceNotFound',
  unknown_action: 'rejectUnknownAction',
  missing_action: 'rejectMissingAction',
  unknown_kind: 'rejectUnknownKind',
  bad_member: 'rejectBadMember',
  member_not_found: 'rejectMemberNotFound',
  no_membership: 'rejectNoMembership',
  duplicate_membership: 'rejectDuplicateMembership',
  already_applied: 'rejectAlreadyApplied',
  bad_op_id: 'rejectBadOpId',
  no_session: 'rejectNoSession',
  // المرحلة 2 (عقد 0031).
  bad_price: 'rejectBadPrice',
  price_conflict: 'rejectPriceConflict',
  unit_locked: 'rejectUnitLocked',
  bad_payload: 'rejectBadPayload',
  credit_limit_not_allowed: 'rejectCreditLimitNotAllowed',
  permission_denied: 'rejectPermissionDenied',
  credit_limit_conflict: 'rejectCreditLimitConflict',
  opening_balance_exists: 'rejectOpeningBalanceExists',
  // المرحلة 5 (عقد 0058–0060).
  bad_amount: 'rejectBadAmount',
  bad_qty: 'rejectBadQty',
  bad_unit: 'rejectBadUnit',
  bad_settle: 'rejectBadSettle',
  not_found: 'rejectNotFound',
  not_owner_row: 'rejectNotOwnerRow',
  rev_conflict: 'rejectRevConflict',
  already_voided: 'rejectAlreadyVoided',
  opening_exists: 'rejectOpeningExists',
  duplicate_payment: 'rejectDuplicatePayment',
  duplicate_name: 'rejectDuplicateName',
  category_inactive: 'rejectCategoryInactive',
  over_correction: 'rejectOverCorrection',
  product_inactive: 'rejectProductInactive',
  // جولة موس 1 (عالي-1/2/3): سقف الرجوع النقدي، مورد الدفعة، وصحة صف الدفعة.
  refund_over_cap: 'rejectRefundOverCap',
  supplier_mismatch: 'rejectSupplierMismatch',
  not_reversible: 'rejectNotReversible',
  supplier_inactive: 'rejectSupplierInactive',
  purchase_voided: 'rejectPurchaseVoided',
  reason_required: 'rejectReasonRequired',
  // إلغاء الرصيد الافتتاحي (0033): القيد مش موجود، أو على العميل قيود تانية.
  opening_balance_missing: 'rejectOpeningBalanceMissing',
  opening_balance_has_entries: 'rejectOpeningBalanceHasEntries',
  // عضو موقوف وقت الإلغاء: الرفض بيقول السبب بدل الرد العام (0033).
  member_inactive: 'rejectMemberInactive',
  // إعادة إرسال عملية سبق حسمها (مراجعة جيمناي هليوم، عالي-8): الرد بييجي
  // بحالة مخزّنة، ولازم يبقى ليها نص مفهوم بدل «العملية اترفضت» العامة.
  already_rejected: 'rejectAlreadyRejected',
  already_review: 'rejectAlreadyReview',
  queue_full: 'rejectQueueFull',
  // المرحلة 3 (مراجعة جيمناي هليوم، عالي-7): كل أكواد الرفض اللي بترجع من
  // بوابات البيع والتحصيل، وإلا شاشة المراجعة بتعرض «العملية اترفضت» وتخفي السبب.
  sale_not_found: 'rejectSaleNotFound',
  sale_not_open: 'rejectSaleNotOpen',
  not_sale_owner: 'rejectNotSaleOwner',
  device_not_sale: 'rejectDeviceNotSale',
  lines_diverged: 'rejectLinesDiverged',
  total_mismatch: 'rejectTotalMismatch',
  receipt_conflict: 'rejectReceiptConflict',
  day_seq_conflict: 'rejectDaySeqConflict',
  collection_duplicate: 'rejectCollectionDuplicate',
  already_reversed: 'rejectAlreadyReversed',
  entry_not_found: 'rejectEntryNotFound',
  entry_not_voidable: 'rejectEntryNotVoidable',
  void_window_expired: 'rejectVoidWindowExpired',
  adjust_without_opening_balance: 'rejectAdjustWithoutOpening',
  adjust_requires_reason: 'rejectAdjustRequiresReason',
  adjust_exceeds_opening: 'rejectAdjustExceedsOpening',
  rows_mismatch: 'rejectRowsMismatch',
  customer_not_found: 'rejectCustomerNotFound',
  line_not_found: 'rejectLineNotFound',
  lines_empty: 'rejectLinesEmpty',
  too_many_lines: 'rejectTooManyLines',
  line_qty_out_of_range: 'rejectLineQtyOutOfRange',
  line_price_out_of_range: 'rejectLinePriceOutOfRange',
  unit_mismatch: 'rejectUnitMismatch',
  duplicate_line: 'rejectDuplicateLine',
  over_limit: 'rejectOverLimit',
  credit_without_customer: 'rejectCreditWithoutCustomer',
  payment_exceeds_total: 'rejectPaymentExceedsTotal',
  price_drift: 'rejectPriceDrift',
  sale_rev_conflict: 'rejectSaleRevConflict',
  owner_changed: 'rejectOwnerChanged',
  business_date_skew: 'rejectBusinessDateSkew',
  take_over_request: 'rejectTakeOverRequest',
  permission_pending: 'rejectPermissionPending',
  row_changed_review_again: 'rejectRowChangedReviewAgain',
  // المرحلة 4 (عقد 0076): التعديل والإلغاء وإلغاء التحصيل والمسامحة.
  sale_not_final: 'rejectSaleNotFinal',
  sale_already_void: 'rejectSaleAlreadyVoid',
  stale_base: 'rejectStaleBase',
  dependency_pending: 'rejectDependencyPending',
  past_window: 'rejectPastWindow',
  late_arrival: 'rejectLateArrival',
  no_change: 'rejectNoChange',
  line_removed: 'rejectLineRemoved',
  collection_not_found: 'rejectCollectionNotFound',
  collection_not_collection: 'rejectCollectionNotCollection',
  collection_already_void: 'rejectCollectionAlreadyVoid',
  void_after_collection_conflict: 'rejectVoidAfterCollectionConflict',
  not_collection_owner: 'rejectNotCollectionOwner',
  settle_required: 'rejectSettleRequired',
  refund_exceeds_surplus: 'rejectRefundExceedsSurplus',
  // حارس الشاشة قبل الإرسال (settleWire): رد بلا مبلغ.
  refund_required: 'rejectRefundRequired',
  nothing_to_forgive: 'rejectNothingToForgive',
  amount_exceeds_balance: 'rejectAmountExceedsBalance',
  superseded: 'rejectSuperseded',
  not_stale: 'rejectNotStale',
  // حذف عميل بلا حركة (0092): مالك بس، ومرفوض لو على العميل أي حركة.
  // (`customer_not_found` موجود قبل كده في عقد المرحلة 3، فبنعيد استخدامه.)
  customer_has_activity: 'rejectCustomerHasActivity',
  // المرحلة 6 (0070): الجرد والإقرار.
  stock_count_conflict: 'rejectStockCountConflict',
  digest_mismatch: 'rejectDigestMismatch',
  product_not_in_shop: 'rejectProductNotInShop',
  month_out_of_range: 'rejectMonthOutOfRange',
  month_in_future: 'rejectMonthInFuture',
  ack_not_past: 'rejectAckNotPast',
  ack_conflicts_count: 'rejectAckConflictsCount',
  ack_exists: 'rejectAckExists',
  // فحص الجرد على الجهاز قبل الطابور (0070 + stock-count.ts).
  bad_live_heads: 'rejectBadLiveHeads',
  bad_live_grams: 'rejectBadLiveGrams',
  bad_live_value: 'rejectBadLiveValue',
  live_mismatch: 'rejectLiveMismatch',
  bad_line: 'rejectBadLine',
  stock_total_overflow: 'rejectStockTotalOverflow',
  bad_counted_at: 'rejectBadCountedAt',
};

export function rejectionKey(reason: string): string {
  return REJECTION_KEYS[reason] ?? 'rejectUnknown';
}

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
