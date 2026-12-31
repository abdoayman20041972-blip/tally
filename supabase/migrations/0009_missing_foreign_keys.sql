-- إصلاح بند منخفض (الفحص المجمع — الجولة 0): مفاتيح أجنبية ناقصة.
-- 0001 اتصلح للمشاريع الجديدة، والملف ده بيوصّل المشروع اللي اتعمل قبل كده.
-- القيود بتتضاف NOT VALID عشان ما تفشلش لو فيه صفوف قديمة مش مطابقة؛
-- التحقق منها بيحصل بأمر validate constraint بعد ما البيانات تتنضف.

do $$ begin
  alter table public.shop_members
    add constraint shop_members_user_id_fkey
    foreign key (user_id) references auth.users(id) not valid;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.customer_ledger
    add constraint customer_ledger_reversed_ref_fkey
    foreign key (reversed_ref_id) references public.customer_ledger(id) not valid;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.supplier_ledger
    add constraint supplier_ledger_reversed_ref_fkey
    foreign key (reversed_ref_id) references public.supplier_ledger(id) not valid;
exception when duplicate_object then null; end $$;
