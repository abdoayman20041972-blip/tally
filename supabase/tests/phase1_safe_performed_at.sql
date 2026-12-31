-- المرحلة 1 (إصلاح مراجعة): `performed_at` المستحيل ما يضيّعش العملية.
begin;
set search_path = public, extensions;
select plan(4);

-- تاريخ مستحيل بيعدّي فحص الشكل؛ لازم يرجع وقت بدل ما يرمي.
select isnt(
  public.safe_timestamptz('2026-02-31T00:00:00Z'),
  null::timestamptz,
  'تاريخ مستحيل (31 فبراير) بيرجع وقت مش استثناء'
);

select isnt(
  public.safe_timestamptz('مش تاريخ خالص'),
  null::timestamptz,
  'نص مش تاريخ بيرجع وقت'
);

select is(
  public.safe_timestamptz('2026-12-22T10:00:00Z'),
  '2026-12-22T10:00:00Z'::timestamptz,
  'التاريخ السليم بيرجع زي ما هو'
);

select is(
  public.safe_timestamptz(null),
  now(),
  'null بيرجع now()'
);

select * from finish();
rollback;
