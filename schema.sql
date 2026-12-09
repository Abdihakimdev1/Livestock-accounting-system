-- =====================================================================
-- Livestock Accounting System — database (Supabase / PostgreSQL)
-- Part 1: tables, helper functions, PIN functions
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

-- ---------- users & access ----------
create table if not exists public.profiles(
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text,
  role text not null default 'viewer' check (role in ('admin','manager','accountant','viewer','custom')),
  active boolean not null default false,
  permissions jsonb not null default '{}'::jsonb,
  language text not null default 'en' check (language in ('en','so')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_pins(
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  verified_until timestamptz,   -- 90 s window: lets a write go through right after the PIN was typed
  unlocked_until timestamptz,   -- sliding session window: lets the user read data after the login PIN
  updated_at timestamptz not null default now()
);

-- ---------- business data ----------
create table if not exists public.app_settings(
  id int primary key default 1 check (id = 1),
  currency text not null default 'ETB' check (currency in ('ETB','USD','SLSH')),
  opening_capital numeric(14,2) not null default 0 check (opening_capital >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.app_settings(id) values (1) on conflict (id) do nothing;

create table if not exists public.livestock(
  id uuid primary key default gen_random_uuid(),
  animal_code text not null unique,
  animal_type text not null,
  gender text not null default 'Male' check (gender in ('Male','Female')),
  quantity numeric(12,2) not null default 1 check (quantity >= 0),
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  current_value numeric(14,2) not null default 0 check (current_value >= 0),
  status text not null default 'live' check (status in ('live','sold','dead')),
  purchase_date date,
  place text,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.livestock_transactions(
  id uuid primary key default gen_random_uuid(),
  livestock_id uuid references public.livestock(id) on delete cascade,
  transaction_type text not null check (transaction_type in ('PURCHASE','SALE','BIRTH','DEATH','TRANSFER','VALUATION','EXPENSE')),
  quantity numeric(12,2) not null default 0,
  amount numeric(14,2) not null default 0,
  cost_amount numeric(14,2) not null default 0,
  category text,
  transaction_date date not null default current_date,
  reference text,
  place text,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.capital_transactions(
  id uuid primary key default gen_random_uuid(),
  transaction_type text not null check (transaction_type in ('OPENING_CAPITAL','CAPITAL_IN','CAPITAL_OUT','LOAN_IN','LOAN_OUT')),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  transaction_date date not null default current_date,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.livestock_valuations(
  id uuid primary key default gen_random_uuid(),
  livestock_id uuid references public.livestock(id) on delete cascade,
  old_value numeric(14,2) not null default 0,
  new_value numeric(14,2) not null default 0,
  valuation_date date not null default current_date,
  notes text,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_log(
  id bigint generated always as identity primary key,
  user_id uuid,
  user_name text,
  action text not null,
  entity text not null,
  record_id text,
  detail jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_livestock_status on public.livestock(status);
create index if not exists idx_livestock_place on public.livestock(place);
create index if not exists idx_livestock_tx_date on public.livestock_transactions(transaction_date);
create index if not exists idx_livestock_tx_type on public.livestock_transactions(transaction_type);
create index if not exists idx_livestock_tx_animal on public.livestock_transactions(livestock_id);
create index if not exists idx_valuations_animal on public.livestock_valuations(livestock_id);
create index if not exists idx_audit_created on public.audit_log(created_at desc);

-- ---------- helper functions (used by RLS) ----------
create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.active from public.profiles p where p.id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role = 'admin')
$$;

create or replace function public.has_perm(m text, a text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p
    where p.id = auth.uid() and p.active
      and (p.role = 'admin' or jsonb_exists(coalesce(p.permissions -> m, '[]'::jsonb), a)))
$$;

create or replace function public.pin_unlocked() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.user_pins u where u.user_id = auth.uid() and u.unlocked_until > now())
$$;

create or replace function public.pin_fresh() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.user_pins u where u.user_id = auth.uid() and u.verified_until > now())
$$;

-- ---------- triggers ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare first_user boolean;
begin
  first_user := not exists(select 1 from public.profiles);
  insert into public.profiles(id, email, full_name, role, active, permissions)
  values (new.id, coalesce(new.email,''), coalesce(new.raw_user_meta_data ->> 'full_name',''),
          case when first_user then 'admin' else 'viewer' end,
          first_user,
          case when first_user then
            '{"animals":["view","add","edit","delete"],"transactions":["view","add","edit","delete"],"expenses":["view","add","edit","delete"],"capital":["view","add","edit","delete"],"reports":["view"],"data":["view","add"]}'::jsonb
          else '{}'::jsonb end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.stamp_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.created_by := auth.uid();
  new.created_by_name := coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), '');
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['livestock','livestock_transactions','capital_transactions','livestock_valuations'] loop
    execute format('drop trigger if exists stamp_creator on public.%I', t);
    execute format('create trigger stamp_creator before insert on public.%I for each row execute function public.stamp_creator()', t);
  end loop;
end $$;

create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  insert into public.audit_log(user_id, user_name, action, entity, record_id, detail)
  values (auth.uid(),
          coalesce((select p.full_name from public.profiles p where p.id = auth.uid()), 'system'),
          tg_op, tg_table_name, r ->> 'id',
          r - 'created_at' - 'created_by' - 'permissions');
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['livestock','livestock_transactions','capital_transactions','livestock_valuations','app_settings','profiles'] loop
    execute format('drop trigger if exists audit_row on public.%I', t);
    execute format('create trigger audit_row after insert or update or delete on public.%I for each row execute function public.audit_row()', t);
  end loop;
end $$;

create or replace function public.protect_last_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active)
     and not exists(select 1 from public.profiles p where p.id <> old.id and p.role = 'admin' and p.active) then
    raise exception 'last_admin' using hint = 'There must always be one active admin.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists protect_last_admin on public.profiles;
create trigger protect_last_admin before update or delete on public.profiles for each row execute function public.protect_last_admin();

-- ---------- PIN functions ----------
create or replace function public.needs_setup() returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists(select 1 from public.profiles)
$$;

create or replace function public.pin_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.user_pins;
begin
  select * into r from public.user_pins where user_id = auth.uid();
  return jsonb_build_object(
    'has_pin', found,
    'unlocked', coalesce(r.unlocked_until > now(), false),
    'fresh', coalesce(r.verified_until > now(), false),
    'locked_seconds', greatest(0, ceil(extract(epoch from (coalesce(r.locked_until, now()) - now())))::int));
end $$;

-- internal: checks a PIN with lockout. Returns jsonb {ok, remaining, locked_seconds}
create or replace function public._check_pin(p_uid uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.user_pins; f int;
begin
  select * into r from public.user_pins where user_id = p_uid for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_pin'); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'locked_seconds', ceil(extract(epoch from (r.locked_until - now())))::int);
  end if;
  if p_pin is not null and p_pin ~ '^[0-9]{6}$' and extensions.crypt(p_pin, r.pin_hash) = r.pin_hash then
    update public.user_pins set failed_attempts = 0, locked_until = null,
      verified_until = now() + interval '90 seconds',
      unlocked_until = now() + interval '12 minutes' where user_id = p_uid;
    return jsonb_build_object('ok', true);
  end if;
  f := r.failed_attempts + 1;
  if f >= 5 then
    update public.user_pins set failed_attempts = 0, locked_until = now() + interval '2 minutes' where user_id = p_uid;
    return jsonb_build_object('ok', false, 'error', 'locked', 'locked_seconds', 120);
  end if;
  update public.user_pins set failed_attempts = f where user_id = p_uid;
  return jsonb_build_object('ok', false, 'error', 'wrong', 'remaining', 5 - f);
end $$;

create or replace function public.verify_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_active() then
    return jsonb_build_object('ok', false, 'error', 'inactive');
  end if;
  return public._check_pin(auth.uid(), p_pin);
end $$;

create or replace function public.set_pin(p_new text, p_current text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); chk jsonb;
begin
  if uid is null or not public.is_active() then return jsonb_build_object('ok', false, 'error', 'inactive'); end if;
  if p_new is null or p_new !~ '^[0-9]{6}$' then return jsonb_build_object('ok', false, 'error', 'format'); end if;
  if p_new ~ '^(\d)\1{5}$' or position(p_new in '01234567890123456789') > 0 or position(p_new in '98765432109876543210') > 0 then
    return jsonb_build_object('ok', false, 'error', 'weak');
  end if;
  if exists(select 1 from public.user_pins where user_id = uid) then
    chk := public._check_pin(uid, p_current);
    if not (chk ->> 'ok')::boolean then return chk; end if;
  end if;
  insert into public.user_pins(user_id, pin_hash, failed_attempts, locked_until, verified_until, unlocked_until, updated_at)
  values (uid, extensions.crypt(p_new, extensions.gen_salt('bf', 10)), 0, null, now() + interval '90 seconds', now() + interval '12 minutes', now())
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null,
    verified_until = excluded.verified_until, unlocked_until = excluded.unlocked_until, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.touch_session() returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.user_pins set unlocked_until = now() + interval '12 minutes'
   where user_id = auth.uid() and unlocked_until > now();
  return found;
end $$;

create or replace function public.lock_session() returns void
language sql security definer set search_path = '' as $$
  update public.user_pins set unlocked_until = now(), verified_until = now() where user_id = auth.uid();
$$;

create or replace function public.update_my_profile(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pin_fresh() then raise exception 'pin_required'; end if;
  if length(btrim(coalesce(p_name,''))) < 2 then raise exception 'name_required'; end if;
  update public.profiles set full_name = left(btrim(p_name), 60), phone = nullif(left(btrim(coalesce(p_phone,'')), 30), '')
   where id = auth.uid();
end $$;

create or replace function public.set_my_language(p_lang text) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set language = p_lang where id = auth.uid() and p_lang in ('en','so');
$$;

create or replace function public.admin_reset_pin(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if not public.pin_fresh() then raise exception 'pin_required'; end if;
  delete from public.user_pins where user_id = p_user;
end $$;

-- =====================================================================
-- Part 2: Row Level Security, role-based access and grants
-- Reads need: active user + module "view" permission + unlocked PIN session.
-- Writes need: module permission + a PIN verified within the last 90 seconds.
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.user_pins enable row level security;
alter table public.app_settings enable row level security;
alter table public.livestock enable row level security;
alter table public.livestock_transactions enable row level security;
alter table public.capital_transactions enable row level security;
alter table public.livestock_valuations enable row level security;
alter table public.audit_log enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or ((select public.is_admin()) and (select public.pin_unlocked())));
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
  using ((select public.is_admin()) and (select public.pin_fresh()))
  with check ((select public.is_admin()) and (select public.pin_fresh()));
-- (no insert/delete policy: users are created and removed by the admin-users edge function)

-- app_settings
drop policy if exists settings_select on public.app_settings;
create policy settings_select on public.app_settings for select to authenticated
  using ((select public.is_active()) and (select public.pin_unlocked()));
drop policy if exists settings_update on public.app_settings;
create policy settings_update on public.app_settings for update to authenticated
  using ((select public.has_perm('capital','edit')) and (select public.pin_fresh()))
  with check ((select public.has_perm('capital','edit')) and (select public.pin_fresh()));

-- livestock (animals)
drop policy if exists livestock_select on public.livestock;
create policy livestock_select on public.livestock for select to authenticated
  using ((select public.pin_unlocked()) and ((select public.has_perm('animals','view')) or (select public.has_perm('reports','view'))));
drop policy if exists livestock_insert on public.livestock;
create policy livestock_insert on public.livestock for insert to authenticated
  with check ((select public.pin_fresh()) and (select public.has_perm('animals','add')));
drop policy if exists livestock_update on public.livestock;
create policy livestock_update on public.livestock for update to authenticated
  using ((select public.pin_fresh()) and (select public.has_perm('animals','edit')))
  with check ((select public.pin_fresh()) and (select public.has_perm('animals','edit')));
drop policy if exists livestock_delete on public.livestock;
create policy livestock_delete on public.livestock for delete to authenticated
  using ((select public.pin_fresh()) and (select public.has_perm('animals','delete')));

-- transactions: EXPENSE rows follow the "expenses" module, everything else follows "transactions"/"animals"
drop policy if exists tx_select on public.livestock_transactions;
create policy tx_select on public.livestock_transactions for select to authenticated
  using ((select public.pin_unlocked()) and (
    (select public.has_perm('transactions','view')) or (select public.has_perm('expenses','view'))
    or (select public.has_perm('animals','view')) or (select public.has_perm('reports','view'))));
drop policy if exists tx_insert on public.livestock_transactions;
create policy tx_insert on public.livestock_transactions for insert to authenticated
  with check ((select public.pin_fresh()) and (
    case when transaction_type = 'EXPENSE' then (select public.has_perm('expenses','add'))
         else ((select public.has_perm('transactions','add')) or (select public.has_perm('animals','add')) or (select public.has_perm('animals','edit'))) end));
drop policy if exists tx_update on public.livestock_transactions;
create policy tx_update on public.livestock_transactions for update to authenticated
  using ((select public.pin_fresh()) and (
    case when transaction_type = 'EXPENSE' then (select public.has_perm('expenses','edit'))
         else ((select public.has_perm('transactions','edit')) or (select public.has_perm('animals','edit'))) end))
  with check ((select public.pin_fresh()) and (
    case when transaction_type = 'EXPENSE' then (select public.has_perm('expenses','edit'))
         else ((select public.has_perm('transactions','edit')) or (select public.has_perm('animals','edit'))) end));
drop policy if exists tx_delete on public.livestock_transactions;
create policy tx_delete on public.livestock_transactions for delete to authenticated
  using ((select public.pin_fresh()) and (
    case when transaction_type = 'EXPENSE' then (select public.has_perm('expenses','delete'))
         else ((select public.has_perm('transactions','delete')) or (select public.has_perm('animals','delete'))) end));

-- capital movements
drop policy if exists capital_select on public.capital_transactions;
create policy capital_select on public.capital_transactions for select to authenticated
  using ((select public.pin_unlocked()) and ((select public.has_perm('capital','view')) or (select public.has_perm('reports','view'))));
drop policy if exists capital_insert on public.capital_transactions;
create policy capital_insert on public.capital_transactions for insert to authenticated
  with check ((select public.pin_fresh()) and (select public.has_perm('capital','add')));
drop policy if exists capital_update on public.capital_transactions;
create policy capital_update on public.capital_transactions for update to authenticated
  using ((select public.pin_fresh()) and (select public.has_perm('capital','edit')))
  with check ((select public.pin_fresh()) and (select public.has_perm('capital','edit')));
drop policy if exists capital_delete on public.capital_transactions;
create policy capital_delete on public.capital_transactions for delete to authenticated
  using ((select public.pin_fresh()) and (select public.has_perm('capital','delete')));

-- valuations
drop policy if exists val_select on public.livestock_valuations;
create policy val_select on public.livestock_valuations for select to authenticated
  using ((select public.pin_unlocked()) and ((select public.has_perm('animals','view')) or (select public.has_perm('reports','view'))));
drop policy if exists val_insert on public.livestock_valuations;
create policy val_insert on public.livestock_valuations for insert to authenticated
  with check ((select public.pin_fresh()) and (select public.has_perm('animals','edit')));

-- audit log: admin only, read-only
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using ((select public.is_admin()) and (select public.pin_unlocked()));

-- ---------- grants ----------
revoke all on all tables in schema public from anon;
revoke all on public.user_pins from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke insert, delete on public.app_settings from authenticated;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- functions: nothing is callable by anon except needs_setup()
revoke execute on all functions in schema public from public, anon;
grant execute on function public.needs_setup() to anon, authenticated;
grant execute on function public.is_active(), public.is_admin(), public.has_perm(text,text),
  public.pin_unlocked(), public.pin_fresh(), public.pin_status(), public.verify_pin(text),
  public.set_pin(text,text), public.touch_session(), public.lock_session(),
  public.update_my_profile(text,text), public.set_my_language(text), public.admin_reset_pin(uuid)
  to authenticated;
revoke execute on function public._check_pin(uuid,text), public.handle_new_user(), public.stamp_creator(),
  public.audit_row(), public.protect_last_admin() from authenticated;

-- =====================================================================
-- Part 3: profile photos (Storage bucket "avatars", one folder per user id)
-- =====================================================================
alter table public.profiles add column if not exists avatar_path text;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 524288, allowed_mime_types = array['image/jpeg','image/png','image/webp'];
drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.pin_fresh()));
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.pin_fresh()))
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.pin_fresh()));
create or replace function public.set_my_avatar(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pin_fresh() then raise exception 'pin_required'; end if;
  if p_path is not null and p_path !~ ('^' || auth.uid()::text || '/[A-Za-z0-9._-]+$') then raise exception 'bad_path'; end if;
  update public.profiles set avatar_path = p_path where id = auth.uid();
end $$;
revoke execute on function public.set_my_avatar(text) from public, anon;
grant execute on function public.set_my_avatar(text) to authenticated;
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
