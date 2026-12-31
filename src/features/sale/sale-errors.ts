/** خريطة أكواد الرفض لنصوص الشاشة (المرحلة 3) — كل كود في مكان واحد. */
import { t } from '../../i18n/ar';

/** كود الخطأ ← مفتاح نص: أي كود مش معروف بيرجع رسالة عامة. */
export function errorCodeKey(error: unknown): Parameters<typeof t>[0] {
  const code = (error as { code?: string; message?: string })?.code ?? '';
  const table: Record<string, Parameters<typeof t>[0]> = {
    device_not_sale: 'saleErrDevice',
    sale_not_found: 'saleErrNotFound',
    sale_not_open: 'saleErrNotOpen',
    not_sale_owner: 'saleErrNotOwner',
    payment_exceeds_total: 'saleErrPayment',
    credit_without_customer: 'saleErrCreditCustomer',
    lines_empty: 'saleErrEmpty',
    too_many_lines: 'saleErrTooMany',
    line_qty_out_of_range: 'saleErrQty',
    line_price_out_of_range: 'saleErrPrice',
    unit_mismatch: 'saleErrUnit',
    duplicate_line: 'saleErrDuplicate',
    receipt_conflict: 'saleErrReceipt',
    day_seq_conflict: 'saleErrDaySeq',
    sale_rev_conflict: 'saleErrRevConflict',
    owner_changed: 'saleErrOwnerChanged',
    lines_diverged: 'saleErrLinesDiverged',
    business_date_skew: 'saleErrBusinessDate',
    total_mismatch: 'saleErrTotal',
    rows_mismatch: 'saleErrRows',
    permission_denied: 'saleErrPermission',
    permission_pending: 'saleErrPending',
    no_session: 'saleErrPermission',
    // المرحلة 3 (مراجعة جيمناي هليوم، عالي-7): الأكواد اللي كانت بتقع على
    // «مش مسموح» أو على نص التحصيل العام.
    bad_payload: 'saleErrBadPayload',
    bad_price: 'saleErrPrice',
    line_not_found: 'saleErrLineNotFound',
    customer_not_found: 'saleErrCustomerNotFound',
    entry_not_found: 'saleErrEntryNotFound',
    entry_not_voidable: 'saleErrCollectionNotVoidable',
    collection_duplicate: 'saleErrCollectionDup',
    already_reversed: 'saleErrCollectionVoided',
    void_window_expired: 'saleErrCollectionWindow',
    adjust_exceeds_opening: 'saleErrAdjustExceeds',
    adjust_without_opening_balance: 'saleErrAdjustNoOpening',
    adjust_requires_reason: 'saleErrAdjustReason',
    row_changed_review_again: 'saleErrRowChanged',
    // 0075: إعادة ربط الجهاز (مالك بس).
    device_not_found: 'deviceRebindMissing',
    bad_device_code: 'deviceRebindBadCode',
    owner_only: 'saleErrPermission',
  };
  return table[code] ?? 'saleErrPermission';
}
