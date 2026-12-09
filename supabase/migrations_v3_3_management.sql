-- v3.3 — Management: let an admin clear the activity (audit) log.
-- Run once in the Supabase SQL editor (also appended to supabase/schema.sql).
create or replace function public.admin_clear_audit() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not public.pin_fresh() then raise exception 'pin_required'; end if;
  delete from public.audit_log where true;
  get diagnostics n = row_count;
  insert into public.audit_log(user_id, user_name, action, entity, record_id, detail)
  values (auth.uid(), coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'system'),
          'CLEAR_AUDIT', 'audit_log', null, jsonb_build_object('removed', n));
  return n;
end $$;
revoke execute on function public.admin_clear_audit() from public, anon;
grant execute on function public.admin_clear_audit() to authenticated;
