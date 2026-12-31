-- إصلاح بند متوسط (الفحص المجمع — الجولة 0): قيود نزاهة ناقصة في القاعدة.
-- 0001 اتصلح للمشاريع الجديدة، والملف ده بيوصّل المشروع اللي اتعمل قبل كده.
-- كل قيد في بلوك لوحده عشان الملف يتشغل أكتر من مرة بأمان.
-- ملاحظة: 0001 بيعمل قيد ضمني اسمه purchases_paid_check، فاسم القيد هنا مختلف
-- عشان مايتبلعش بصمت في مشروع جديد.

do $$ begin
  alter table public.sale_lines
    add constraint sale_lines_unit_check check (unit in ('kg','piece','head'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.waste_logs
    add constraint waste_logs_unit_check check (unit in ('kg','piece','head'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.purchases
    add constraint purchases_paid_amount_check check (paid >= 0 and paid <= total);
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.sales
    add constraint sales_amounts_check check (
      total >= 0 and paid_cash >= 0 and on_credit >= 0
      and paid_cash <= total and on_credit <= total
    );
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.stock_counts
    add constraint stock_counts_target_month_check
    check (target_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$');
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.review_queue
    add constraint review_queue_op_id_key unique (op_id);
exception when duplicate_object or duplicate_table then null; end $$;
