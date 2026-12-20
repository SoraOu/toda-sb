-- 0010: simpler payment records, user management, activity log for access changes.
-- Run in the Supabase SQL editor after 0001-0009, BEFORE deploying the matching JS.

-- ========== 1. PAYMENTS: who paid, how much, MTOP No., OR No. ==========
-- The encoder (super_admin) records payments; the cashier side (admin) only does
-- pre-registration and gets the automatic MTOP No. MTPFMS only keeps
-- the payer, the amount, the MTOP No. and the OR No. / date so the permit can print them.
alter table holder_payments add column if not exists payer_name text;
alter table holder_payments add column if not exists mtop_no    text;
alter table holder_payments alter column purpose drop not null;   -- optional now (violation fines still set it)

-- Only the encoder (super_admin) reads or writes payments. 0009 let admin in too; admin is the cashier side.
drop policy if exists payments_read on holder_payments;
drop policy if exists payments_ins  on holder_payments;
drop policy if exists payments_upd  on holder_payments;
create policy payments_read on holder_payments for select to authenticated using (is_super());
create policy payments_ins  on holder_payments for insert to authenticated with check (is_super());
create policy payments_upd  on holder_payments for update to authenticated using (is_super()) with check (is_super());

-- Payer and MTOP No. are copied from the holder when the app does not send them.
-- They are kept on the receipt, so a later transfer or a new MTOP numbering year does not rewrite old payments.
create or replace function fill_payment_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
declare h holders;
begin
  select * into h from holders where id = new.holder_id;
  new.payer_name := coalesce(nullif(btrim(new.payer_name), ''), h.name);
  new.mtop_no    := coalesce(nullif(btrim(new.mtop_no), ''), h.mtop_no);
  return new;
end $$;
drop trigger if exists holder_payments_fill on holder_payments;
create trigger holder_payments_fill before insert on holder_payments
  for each row execute function fill_payment_snapshot();

-- Fill the two new columns on payments recorded before this migration.
-- Triggers are switched off: the guard trigger refuses edits, and this must not flood the activity log.
alter table holder_payments disable trigger user;
update holder_payments p set payer_name = coalesce(p.payer_name, h.name), mtop_no = coalesce(p.mtop_no, h.mtop_no)
  from holders h where h.id = p.holder_id and (p.payer_name is null or p.mtop_no is null);
alter table holder_payments enable trigger user;

-- Activity log text: purpose may now be empty.
create or replace function log_extra_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text; t text;
begin
  if tg_table_name = 'associations' then
    t := case when tg_op = 'INSERT' then 'Added association ' || new.name
              else 'Edited association ' || new.name end;
    insert into activity_log(action, table_name, row_id, detail)
    values (case when tg_op = 'INSERT' then 'ASSOC_ADD' else 'ASSOC_EDIT' end, 'associations', new.id, jsonb_build_object('text', t));
    return null;
  end if;

  select name into n from holders where id = new.holder_id;
  if tg_table_name = 'holder_payments' then
    if tg_op = 'INSERT' then
      t := 'Payment ₱' || to_char(new.amount, 'FM999,999,990.00')
           || ' (OR ' || new.or_no || coalesce(', MTOP ' || new.mtop_no, '') || ')'
           || coalesce(' · ' || new.purpose, '')
           || ' for ' || coalesce(n, '#' || new.holder_id)
           || case when new.payer_name is not null and lower(new.payer_name) <> lower(coalesce(n, '')) then ', paid by ' || new.payer_name else '' end;
      insert into activity_log(action, table_name, row_id, detail) values ('PAYMENT', 'holder_payments', new.id, jsonb_build_object('text', t, 'name', n));
    elsif new.voided_on is not null and old.voided_on is null then
      t := 'Voided payment OR ' || new.or_no || ' for ' || coalesce(n, '#' || new.holder_id) || ': ' || new.void_reason;
      insert into activity_log(action, table_name, row_id, detail) values ('VOID_PAYMENT', 'holder_payments', new.id, jsonb_build_object('text', t, 'name', n));
    end if;
  else
    if tg_op = 'INSERT' then
      t := 'Violation recorded for ' || n || ': ' || new.violation;
      insert into activity_log(action, table_name, row_id, detail) values ('VIOLATION', 'holder_violations', new.id, jsonb_build_object('text', t, 'name', n));
    elsif new.voided_on is not null and old.voided_on is null then
      t := 'Voided violation for ' || n || ': ' || new.void_reason;
      insert into activity_log(action, table_name, row_id, detail) values ('VOID_VIOLATION', 'holder_violations', new.id, jsonb_build_object('text', t, 'name', n));
    elsif new.settled_on is not null and old.settled_on is null then
      t := 'Settled violation for ' || n || ': ' || new.violation;
      insert into activity_log(action, table_name, row_id, detail) values ('SETTLE', 'holder_violations', new.id, jsonb_build_object('text', t, 'name', n));
    end if;
  end if;
  return null;
end $$;

-- ========== 2. USERS: turn access off without deleting the account ==========
alter table mtpfms_roles add column if not exists disabled_at timestamptz;

-- A turned-off account has no role, so every RLS policy refuses it.
create or replace function current_app_role() returns app_role
language sql stable security definer set search_path = public as
$$ select role from mtpfms_roles where user_id = auth.uid() and disabled_at is null $$;

-- Super Administrator: every login account, with its role (none = no access yet).
-- Accounts are created in Supabase > Authentication > Users; access is given here.
create or replace function public.admin_list_users()
returns table (user_id uuid, email text, full_name text, role app_role, disabled_at timestamptz,
               last_sign_in_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
#variable_conflict use_column
begin
  if not is_super() then
    raise exception 'Only a Super Administrator can manage users.' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text, r.full_name, r.role, r.disabled_at, u.last_sign_in_at, u.created_at
      from auth.users u
      left join public.mtpfms_roles r on r.user_id = u.id
     order by (r.user_id is null), r.role, lower(u.email);
end $$;
revoke execute on function public.admin_list_users() from public, anon;
grant  execute on function public.admin_list_users() to authenticated;

-- Give access, change the role or name, turn access off or back on. Written to the activity log.
create or replace function public.admin_set_user(p_user uuid, p_role app_role, p_name text, p_active boolean)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare
  em   text;
  prev mtpfms_roles;
  nm   text := nullif(btrim(coalesce(p_name, '')), '');
  who  text;
  n    int;
  ch   jsonb := '{}';
  t    text;
  rn   constant jsonb := '{"super_admin":"Super Administrator","admin":"Administrator","viewer":"Viewer"}';
begin
  if not is_super() then
    raise exception 'Only a Super Administrator can manage users.' using errcode = '42501';
  end if;
  if p_role is null or p_active is null then raise exception 'Choose a role.'; end if;

  select email into em from auth.users where id = p_user;
  if em is null then raise exception 'That login account no longer exists.'; end if;

  if p_user = auth.uid() and (p_role <> 'super_admin' or not p_active) then
    raise exception 'You cannot change your own role or turn off your own access.';
  end if;

  select * into prev from mtpfms_roles where user_id = p_user for update;

  -- never leave the system without an active Super Administrator (rows are locked so two
  -- super admins cannot demote each other at the same moment)
  if prev.user_id is not null and prev.role = 'super_admin' and prev.disabled_at is null
     and (p_role <> 'super_admin' or not p_active) then
    perform 1 from mtpfms_roles where role = 'super_admin' and disabled_at is null for update;
    select count(*) into n from mtpfms_roles where role = 'super_admin' and disabled_at is null;
    if n <= 1 then raise exception 'At least one active Super Administrator must remain.'; end if;
  end if;

  insert into mtpfms_roles (user_id, role, full_name, disabled_at)
  values (p_user, p_role, nm, case when p_active then null else now() end)
  on conflict (user_id) do update
     set role = excluded.role,
         full_name = excluded.full_name,
         disabled_at = case when p_active then null else coalesce(mtpfms_roles.disabled_at, now()) end;

  who := coalesce(nm, prev.full_name, em);
  if prev.user_id is null then
    t := 'Gave ' || who || ' (' || em || ') ' || (rn ->> p_role::text) || ' access';
    ch := jsonb_build_object('role', jsonb_build_object('from', null, 'to', p_role), 'access', jsonb_build_object('from', 'none', 'to', 'on'));
  else
    if prev.role <> p_role then ch := ch || jsonb_build_object('role', jsonb_build_object('from', prev.role, 'to', p_role)); end if;
    if prev.full_name is distinct from nm then ch := ch || jsonb_build_object('full_name', jsonb_build_object('from', prev.full_name, 'to', nm)); end if;
    if (prev.disabled_at is null) <> p_active then
      ch := ch || jsonb_build_object('access', jsonb_build_object('from', case when prev.disabled_at is null then 'on' else 'off' end,
                                                                  'to',   case when p_active then 'on' else 'off' end));
    end if;
    if ch = '{}' then return; end if;
    t := case when ch ? 'access' and not p_active then 'Turned off access for ' || who
              when ch ? 'access' and p_active then 'Turned on access for ' || who
              else 'Changed user ' || who end;
    if ch ? 'role' then t := t || ' (role: ' || (rn ->> prev.role::text) || ' → ' || (rn ->> p_role::text) || ')'; end if;
  end if;

  insert into activity_log (action, table_name, row_id, detail)
  values ('USER', 'mtpfms_roles', null, jsonb_build_object('text', t, 'user_id', p_user, 'email', em, 'changed', ch));
end $$;
revoke execute on function public.admin_set_user(uuid, app_role, text, boolean) from public, anon;
grant  execute on function public.admin_set_user(uuid, app_role, text, boolean) to authenticated;

notify pgrst, 'reload schema';
