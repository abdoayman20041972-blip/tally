-- إصلاح بند حرج (الفحص المجمع — الجولة 0): receipt_no نص مش integer.
-- خطة 6.2: الرقم = {deviceCode}-{YYMMDD}-{seq:4}، فأول بيع في المرحلة 3 كان
-- هيقع بـ 22P02 لو العمود فضل integer.
-- 0001 اتصلح للمشاريع الجديدة، والملف ده بيوصّل المشروع اللي اتعمل قبل كده لنفس الشكل.

alter table public.sales
  alter column receipt_no type text using receipt_no::text;
