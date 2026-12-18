-- Payment history, violation records, association details.
-- Run in the Supabase SQL editor after 0001-0008.
-- Rows are never deleted: a mistake is voided (with a reason) and stays on record.

-- ========== PAYMENTS ==========
create table holder_payments (
  id          bigint generated always as identity primary key,
  holder_id   bigint not null references holders(id),
  paid_on     date   not null default current_date,
  or_no       text   not null check (btrim(or_no) <> ''),
  purpose     text   not null check (purpose in ('Franchise fee','Renewal fee','Late renewal penalty','Violation fine','Transfer fee','Other')),
  amount      numeric(12,2) not null check (amount >= 0),
  for_year    int    check (for_year between 2000 and 2100),   -- franchise year the fee is for
  note        text,
  voided_on   date,
  void_reason text,
  by_user     uuid references auth.users(id) default auth.uid(),
  by_role     app_role default current_app_role(),
  check (voided_on is null or nullif(btrim(void_reason),'') is not null)
);
create index holder_payments_holder_ix on holder_payments (holder_id);
create index holder_payments_paid_ix   on holder_payments (paid_on);

-- ========== VIOLATIONS ==========
create table holder_violations (
  id           bigint generated always as identity primary key,
  holder_id    bigint not null references holders(id),
  committed_on date   not null,
  violation    text   not null check (btrim(violation) <> ''),
  place        text,
  ticket_no    text,
  fine         numeric(12,2) not null default 0 check (fine >= 0),
  note         text,
  settled_on   date,
  payment_id   bigint references holder_payments(id),         -- the fine's receipt, when there is a fine
  voided_on    date,
  void_reason  text,
  by_user      uuid references auth.users(id) default auth.uid(),
  by_role      app_role default current_app_role(),
  check (voided_on is null or nullif(btrim(void_reason),'') is not null)
);
create index holder_violations_holder_ix on holder_violations (holder_id);

-- Only the void / settle columns may change after a row is written, and only once.
create function guard_payment_update() returns trigger
language plpgsql as $$
begin
  if old.voided_on is not null then raise exception 'This payment is already voided.'; end if;
  if (to_jsonb(new) - 'voided_on' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_on' - 'void_reason') then
    raise exception 'A payment cannot be edited. Void it and record it again.';
  end if;
  return new;
end $$;
create trigger holder_payments_guard before update on holder_payments
  for each row execute function guard_payment_update();

create function guard_violation_update() returns trigger
language plpgsql as $$
begin
  if old.voided_on is not null then raise exception 'This violation is already voided.'; end if;
  if old.settled_on is not null and new.voided_on is null then raise exception 'This violation is already settled.'; end if;
  if (to_jsonb(new) - 'voided_on' - 'void_reason' - 'settled_on' - 'payment_id')
     is distinct from (to_jsonb(old) - 'voided_on' - 'void_reason' - 'settled_on' - 'payment_id') then
    raise exception 'A violation cannot be edited. Void it and record it again.';
  end if;
  return new;
end $$;
create trigger holder_violations_guard before update on holder_violations
  for each row execute function guard_violation_update();

-- ========== ASSOCIATION DETAILS ==========
alter table associations add column if not exists route     text;
alter table associations add column if not exists president text;
alter table associations add column if not exists contact   text;
alter table associations add column if not exists officers  text;
alter table associations add column if not exists note      text;

-- Seed routes from the list that was hard-coded in js/app.js (the app still falls back to it when route is empty).
update associations a set route = v.route from (values
  ('ARMOTODA','ARGAO-MOGPOG & V.V.'),('ASPTODA','ANAPOG-SIBUCAO-POBLACION & V.V.'),('BMTODA','BALANACAN-MOGPOG & V.V.'),
  ('BPTODA','BOCBOC-PUTING BUHANGIN & V.V.'),('BSMBBCTODA','ILAYA-BAYAN & V.V.'),('BTODA','BINTAKAY-BAYAN & V.V.'),
  ('CAPTODA','CAPAYANG-BAYAN & V.V.'),('GUITODA','GUISIAN-PAYE-BAYAN & V.V.'),('ICLBTODA','INO-CAPAYANG-LAON-BAYAN & V.V.'),
  ('MATODA','MATAAS NA BAYAN-MAMPAITAN-BAYAN & V.V.'),('MMMTODA','MALAYAK-MAGAPUA & V.V.'),('MTLTTA','MOGPOG-TARUG-LAMESA & V.V.'),
  ('NJBTODA','NANGKA-JANAGDONG-BAYAN & V.V.'),('NLPODA','NANGKA-LAON-BAYAN & V.V.'),('SPODA','SUMANGGA-BAYAN & V.V.')
) as v(name, route) where a.name = v.name and a.route is null;

-- ========== RLS ==========
alter table holder_payments   enable row level security;
alter table holder_violations enable row level security;

create policy payments_read on holder_payments for select to authenticated using (is_admin());
create policy payments_ins  on holder_payments for insert to authenticated with check (is_admin());
create policy payments_upd  on holder_payments for update to authenticated using (is_admin()) with check (is_admin());

create policy violations_read on holder_violations for select to authenticated using (is_admin());
create policy violations_ins  on holder_violations for insert to authenticated with check (is_admin());
create policy violations_upd  on holder_violations for update to authenticated using (is_admin()) with check (is_admin());

-- Associations: admin+ edit details, only super_admin adds new ones. No delete.
create policy assoc_upd on associations for update to authenticated using (is_admin()) with check (is_admin());
create policy assoc_ins on associations for insert to authenticated with check (is_super());

grant select, insert, update on holder_payments, holder_violations to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant insert, update on associations to authenticated;

-- ========== ACTIVITY LOG (written by the database) ==========
create function log_extra_change() returns trigger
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
      t := 'Payment ' || new.purpose || ' ₱' || to_char(new.amount, 'FM999,999,990.00') || ' (OR ' || new.or_no || ') for ' || n;
      insert into activity_log(action, table_name, row_id, detail) values ('PAYMENT', 'holder_payments', new.id, jsonb_build_object('text', t, 'name', n));
    elsif new.voided_on is not null and old.voided_on is null then
      t := 'Voided payment OR ' || new.or_no || ' for ' || n || ': ' || new.void_reason;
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

create trigger holder_payments_log   after insert or update on holder_payments   for each row execute function log_extra_change();
create trigger holder_violations_log after insert or update on holder_violations for each row execute function log_extra_change();
create trigger associations_log      after insert or update on associations      for each row execute function log_extra_change();

-- ========== PERMANENT DELETE (replaces 0008's delete_holder) ==========
-- Same as 0008, plus: a holder with any payment or violation cannot be permanently deleted.
create or replace function public.delete_holder(p_holder bigint)
returns void
language plpgsql security definer set search_path = public as $$
declare h holders;
begin
  if not is_super() then
    raise exception 'Only a Super Administrator can permanently delete a record.' using errcode = '42501';
  end if;

  select * into h from holders where id = p_holder for update;
  if h.id is null then
    raise exception 'That record no longer exists.';
  end if;
  if h.archived_on is null then
    raise exception 'Archive this record first, then delete it.';
  end if;
  if exists (select 1 from holders d where d.operator_id = h.id) then
    raise exception 'This operator still has drivers (including archived ones). Delete them first.';
  end if;

  -- payments and violations are official records: never erased (added in 0009)
  if exists (select 1 from holder_payments where holder_id = h.id)
     or exists (select 1 from holder_violations where holder_id = h.id) then
    raise exception 'This record has payments or violations on file. They are kept as official records, so it cannot be permanently deleted.';
  end if;

  delete from holder_chassis         where holder_id = h.id;
  delete from holder_renewals        where holder_id = h.id;
  delete from holder_status_history  where holder_id = h.id;
  delete from holder_transfers       where holder_id = h.id;
  delete from pre_registrations      where holder_id = h.id;

  -- keep the audit trail, drop the personal data inside it
  update activity_log set detail = jsonb_build_object('redacted', true)
   where table_name = 'holders' and row_id = h.id;

  delete from holders where id = h.id;

  insert into activity_log(action, table_name, row_id, detail)
  values ('DELETE', 'holders', h.id,
          jsonb_build_object('class', h.classification, 'type', h.category, 'mtop', h.mtop_no));
end $$;


-- ========== REALTIME ==========
alter publication supabase_realtime add table holder_payments, holder_violations, associations;

notify pgrst, 'reload schema';
