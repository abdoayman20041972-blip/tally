-- مؤقت: هل المنفّذ نفسه بيرجّع صفر صف، ولا المشكلة في طبقة البوابة؟
begin;
set search_path = public, extensions;
select plan(1);

insert into public.shops (id, name) values ('a8888888-8888-4888-8888-888888888888', 'dbg');
insert into auth.users (id, email) values ('d8888888-0000-4000-8000-000000000001', 'dbg@test.local');
insert into public.shop_members (id, user_id, shop_id, display_name, role)
values ('e8888888-0000-4000-8000-000000000001', 'd8888888-0000-4000-8000-000000000001',
        'a8888888-8888-4888-8888-888888888888', 'مالك', 'owner');
insert into public.suppliers (id, shop_id, name)
values ('a8888888-0000-4000-8000-00000000000a', 'a8888888-8888-4888-8888-888888888888', 'مورد');

create function pg_temp.probe() returns text language plpgsql security definer as $$
declare
  v jsonb := jsonb_build_object(
     'kind', 'set_supplier_active', 'op_id', 'f8888888-0000-4000-8000-000000000001',
     'supplier_id', 'a8888888-0000-4000-8000-00000000000a', 'base_rev', 0,
     'active', false);
  v_ret int;
  v_exec int;
begin
  perform set_config('request.jwt.claims', '{"sub":"d8888888-0000-4000-8000-000000000001"}', true);
  begin
    v_exec := public.execute_phase5_money_operation(
      'a8888888-8888-4888-8888-888888888888', 'd8888888-0000-4000-8000-000000000001',
      'owner', 'set_supplier_active', v, 'f8888888-0000-4000-8000-000000000001');
  exception when others then
    return 'EXEC_ERR:' || SQLERRM;
  end;
  begin
    v_ret := public.execute_operation(
      'a8888888-8888-4888-8888-888888888888', 'd8888888-0000-4000-8000-000000000001',
      'owner', 'set_supplier_active', v, 'f8888888-0000-4000-8000-000000000002');
  exception when others then
    return 'GATEWAY_ERR:' || SQLERRM || ' | exec=' || v_exec::text;
  end;
  return 'exec=' || v_exec::text || ' gateway=' || v_ret::text
    || ' row=' || coalesce((select s.rev::text || '/' || s.active::text from public.suppliers s
         where s.id = 'a8888888-0000-4000-8000-00000000000a'), 'missing');
end $$;

select is(pg_temp.probe(), 'PROBE', 'probe');
select * from finish();
rollback;
