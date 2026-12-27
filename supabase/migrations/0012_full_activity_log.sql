-- 0012: every activity is logged with the person's name, and nobody can fake or change an entry.
-- Run in the Supabase SQL editor after 0010 and 0011. Safe to run more than once.
-- Only Super Administrators can read the log (policy log_read, from 0001; not changed here).

-- ========== 1. WHO: the name is saved on the entry itself ==========
-- So the log still says who did it after a name change or after a login is removed.
alter table public.activity_log add column if not exists user_name text;

create or replace function public.stamp_activity() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  -- always taken from the signed-in account, never from the browser
  new.at      := now();
  new.user_id := auth.uid();
  new.role    := current_app_role();
  new.user_name := case when auth.uid() is null then null else coalesce(
    (select nullif(btrim(r.full_name), '') from mtpfms_roles r where r.user_id = auth.uid()),
    (select u.email::text from auth.users u where u.id = auth.uid())) end;
  return new;
end $$;
drop trigger if exists activity_log_stamp on public.activity_log;
create trigger activity_log_stamp before insert on public.activity_log
  for each row execute function public.stamp_activity();

-- Names for the entries already there.
update public.activity_log l
   set user_name = coalesce(nullif(btrim(r.full_name), ''), u.email::text)
  from auth.users u left join public.mtpfms_roles r on r.user_id = u.id
 where u.id = l.user_id and l.user_name is null;

-- ========== 2. Only the database writes the log ==========
drop policy if exists log_ins on public.activity_log;
revoke insert, update, delete, truncate on public.activity_log from authenticated, anon;

-- renew_franchise() wrote to the log with the caller's own rights. Its UPDATE is already logged by the
-- holders trigger, so the extra entry is not needed. (The app does not call this function.)
create or replace function public.renew_franchise(p_holder bigint, p_year int) returns void
language plpgsql security invoker as $$
declare h holders; new_exp date := make_date(p_year, 12, 31);
begin
  select * into h from holders where id = p_holder for update;
  if h.id is null or h.classification = 'Driver' or h.archived_on is not null then
    raise exception 'Not renewable.'; end if;
  if h.status in ('Suspended','Cancelled') then
    raise exception 'Set the status to Active first, then renew.'; end if;
  if new_exp <= h.expires_on then
    raise exception 'The new expiry must be later than %.', h.expires_on; end if;
  insert into holder_renewals(holder_id, old_expiry, new_expiry) values (h.id, h.expires_on, new_exp);
  update holders set expires_on = new_exp, status = 'Active' where id = h.id;
end $$;

-- ========== 3. Activities that change no record: sign in/out, view, print, export, import ==========
-- The app reports them here. Who and when are stamped above; the holder's name is looked up here.
create or replace function public.log_event(p_action text, p_holder bigint default null, p_text text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare
  n text;
  t text := left(btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')), 200);
begin
  if current_app_role() is null then return; end if;
  if p_action is null or p_action not in ('LOGIN','LOGOUT','VIEW','PRINT','EXPORT','IMPORT') then
    raise exception 'Unknown activity.';
  end if;
  if p_action in ('LOGIN','LOGOUT') then
    insert into activity_log(action, table_name, detail)
    values (p_action, 'session', jsonb_build_object('text', case p_action when 'LOGIN' then 'Signed in' else 'Signed out' end));
    return;
  end if;
  if p_holder is not null then
    select name into n from holders where id = p_holder;
    if n is null then return; end if;
    -- table_name 'holders': a permanent delete also removes the name from these entries
    insert into activity_log(action, table_name, row_id, detail)
    values (p_action, 'holders', p_holder, jsonb_build_object('name', n, 'text',
            case p_action when 'VIEW' then 'Viewed ' || n
                          else initcap(p_action) || 'ed ' || coalesce(nullif(t, ''), 'record') || ' for ' || n end));
    return;
  end if;
  if t = '' then return; end if;
  insert into activity_log(action, table_name, detail) values (p_action, 'app', jsonb_build_object('text', t));
end $$;
revoke execute on function public.log_event(text, bigint, text) from public, anon;
grant  execute on function public.log_event(text, bigint, text) to authenticated;

-- ========== 4. Pre-registrations (cashier side) ==========
create or replace function public.log_pre_registration() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if tg_op = 'DELETE' then   -- the holder was permanently deleted: keep the entry, drop the name
    update activity_log set detail = jsonb_build_object('redacted', true)
     where table_name = 'pre_registrations' and row_id = old.id;
    return null;
  end if;
  if tg_op = 'INSERT' then
    t := 'Pre-registered ' || new.name || ' (MTOP ' || new.mtop_no || ')';
  elsif new.status = 'completed' and old.status <> 'completed' then
    t := 'Completed pre-registration of ' || new.name || ' (MTOP ' || new.mtop_no || ')';
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then
    t := 'Discarded pre-registration of ' || new.name || ' (MTOP ' || new.mtop_no || ')';
  else
    return null;             -- 'seen' is only the notification bell
  end if;
  insert into activity_log(action, table_name, row_id, detail)
  values ('PREREG', 'pre_registrations', new.id, jsonb_build_object('text', t, 'name', new.name));
  return null;
end $$;
drop trigger if exists pre_registrations_log on public.pre_registrations;
create trigger pre_registrations_log after insert or update or delete on public.pre_registrations
  for each row execute function public.log_pre_registration();

-- ========== 5. Chassis numbers ==========
-- Restricted data: the log says that it changed, not the number itself.
create or replace function public.log_chassis_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare hid bigint := case when tg_op = 'DELETE' then old.holder_id else new.holder_id end; n text;
begin
  if tg_op = 'UPDATE' and new.chassis_no is not distinct from old.chassis_no then return null; end if;
  select name into n from holders where id = hid;
  insert into activity_log(action, table_name, row_id, detail)
  values ('CHASSIS', 'holders', hid, jsonb_build_object('name', n, 'text',
          case tg_op when 'INSERT' then 'Added' when 'DELETE' then 'Removed' else 'Changed' end
          || ' the chassis number of ' || coalesce(n, '#' || hid)));
  return null;
end $$;
drop trigger if exists holder_chassis_log on public.holder_chassis;
create trigger holder_chassis_log after insert or update or delete on public.holder_chassis
  for each row execute function public.log_chassis_change();

create index if not exists activity_log_user_ix on public.activity_log (user_id, id desc);

notify pgrst, 'reload schema';
