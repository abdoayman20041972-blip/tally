-- المرحلة 1 (0026 — مصفوفة الدوال في phase1_function_matrix.sql): دالة الـtrigger
-- اللي بتحسب علامة `written_while_inactive` اتولدت بصلاحية EXECUTE الافتراضية
-- لـPUBLIC، يعني `anon` كمان كان يقدر ينفّذها. مصفوفة الدوال بترفض أي دالة في
-- public ينفذها anon، والقاعدة إن الصلاحية تتسحب وتتمنح بالاسم.
--
-- مش محتاجة EXECUTE لأي دور عميل: Postgres مش بيفحص صلاحية الدالة وقت إطلاق
-- الـtrigger، والـtrigger نفسه مملوك لصاحب الجدول. فالمنع هنا ما بيكسرش الإدخال.

revoke all on function public.poc_notes_mark_inactive() from public;
revoke all on function public.poc_notes_mark_inactive() from anon, authenticated;
