-- المرحلة ٣: نطاق السجل لأكواد الرفض الجديدة.
--
-- 0031 كان بيعرّف النطاق لـ15 نوع؛ الأنواع الـ11 الجديدة ليها أكوادها. القاعدة:
-- كل ما يخص البيع والتحصيل مشترك (الكاشير بيشوف عملياته)، وكل ما يخص تصحيح
-- الرصيد الافتتاحي ونافذة الإلغاء للمالك.
--
-- الدالة `immutable` زي الأصل، والنسخة دي بتضم كل الأكواد القديمة والجديدة.

create or replace function public.operation_reason_scope(p_reason text)
returns text
language sql
immutable
as $$
  select case
    when p_reason in ('bad_device', 'bad_device_code', 'device_name_too_long',
                      'device_code_taken', 'device_not_found',
                      'bad_price', 'price_conflict',
                      -- المرحلة ٣: أخطاء البيع اليومية — الكاشير بيشوفها
                      'sale_not_found', 'sale_not_open', 'not_sale_owner',
                      'receipt_conflict', 'day_seq_conflict', 'total_mismatch',
                      'lines_empty', 'too_many_lines', 'line_not_found', 'duplicate_line',
                      'line_qty_out_of_range', 'line_price_out_of_range', 'unit_mismatch',
                      'credit_without_customer', 'payment_exceeds_total',
                      'lines_diverged', 'rows_mismatch', 'bad_payload',
                      'business_date_skew',
                      'collection_duplicate', 'entry_not_found', 'entry_not_voidable',
                      'already_reversed', 'device_not_sale', 'customer_not_found') then 'shared'
    else 'owner'
  end;
$$;

revoke all on function public.operation_reason_scope(text) from public;
revoke all on function public.operation_reason_scope(text) from anon, authenticated;

