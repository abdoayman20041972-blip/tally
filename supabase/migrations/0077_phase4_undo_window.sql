-- المرحلة 4 (بند 4): إعداد مهلة التراجع `cashier_undo_minutes`.
--
-- الملزمة بتقبل ضبط المهلة لدقيقة للتجربة، والخطة القديمة كانت بأيام. الإعداد
-- واحد بالدقايق، في المفاتيح المغلقة، بواجهة للمالك، وبيتزامن لكل الأجهزة لأنه
-- حاكم على سلوك الكاشير (بند 1 و4).
--
-- الملف ده بيصون شكل القيمة بس: `minutes` هي اللي بتتكتب، و`at` و`history`
-- بيتحسبوا هنا في trigger — عشان «التغيير بيسري على العمليات اللي performed_at
-- بتاعها بعد وقت التغيير، ومش بيرجع يقيّم عمليات قديمة» (بند 1) يبقى قابل
-- للتنفيذ من غير ما نضيف جدول تاريخ للإعدادات.
--
-- التحقق والتنفيذ في 0076 (`validate_undo_setting` / `execute_undo_setting`)،
-- والقراءة للكاشير من `is_basic_setting` هنا.

-- ---------- (1) صيانة القيمة ----------
create or replace function public.settings_undo_window_value()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb;
  v_history jsonb := '[]'::jsonb;
  v_minutes int;
  v_old_minutes int;
  v_at timestamptz;
begin
  if new.key <> 'cashier_undo_minutes' then
    return new;
  end if;

  -- (ل-6) التحويل محروس: قيمة مش رقمية كانت بترمي استثناء وقت الكتابة.
  begin
    v_minutes := coalesce((new.value->>'minutes')::int, 1440);
  exception when others then
    v_minutes := 1440;
  end;
  v_at := now();

  if tg_op = 'UPDATE' then
    v_old := old.value;
    v_old_minutes := coalesce((v_old->>'minutes')::int, 1440);
    v_history := coalesce(v_old->'history', '[]'::jsonb);
    if v_old_minutes = v_minutes then
      -- نفس القيمة: مفيش تغيير، ومفيش فترة جديدة.
      v_at := coalesce((v_old->>'at')::timestamptz, old.created_at);
    else
      v_history := v_history || jsonb_build_object(
        'minutes', v_old_minutes,
        'from', coalesce((v_old->>'at')::timestamptz, old.created_at),
        'to', now()
      );
    end if;
  end if;

  -- (ل-6) دمج مش استبدال: أي مفتاح مستقبلي في القيمة ما بيتشالش.
  new.value := coalesce(new.value, '{}'::jsonb) || jsonb_build_object(
    'minutes', v_minutes,
    'at', v_at,
    'history', v_history
  );
  return new;
end;
$$;

revoke all on function public.settings_undo_window_value() from public;
revoke all on function public.settings_undo_window_value() from anon, authenticated;

drop trigger if exists settings_undo_window_value on public.settings;
create trigger settings_undo_window_value
  before insert or update on public.settings
  for each row execute function public.settings_undo_window_value();

-- ---------- (2) القيمة الافتراضية ----------
-- 1440 دقيقة = يوم (بند 1)، والمدى المسموح 0..10080 (أسبوع).
insert into public.settings (id, shop_id, key, value)
select gen_random_uuid(), s.id, 'cashier_undo_minutes',
       jsonb_build_object('minutes', 1440)
from public.shops s
on conflict (shop_id, key) do nothing;

-- ---------- (3) الكاشير بيقرا الإعداد ----------
-- الإعداد حاكم على سلوك الكاشير، فلازم يوصله بالمزامنة: الشاشة بتحسب
-- `past_window` بدري، والسيرفر هو اللي بيحسم (fail-closed).
create or replace function public.is_basic_setting(p_key text)
returns boolean
language sql
immutable
as $$
  select coalesce(
    p_key in ('shop_name', 'currency', 'receipt_footer', 'tax_rate', 'cashier_undo_minutes'),
    false
  );
$$;

revoke all on function public.is_basic_setting(text) from public;
revoke all on function public.is_basic_setting(text) from anon;
grant execute on function public.is_basic_setting(text) to authenticated;
