-- ONE-TIME CLEAN-UP: delete every registered holder (dummy test data) so the system starts empty.
-- Run the whole file once in Supabase > SQL Editor. It cannot be undone.
-- This is not a migration: do not copy it into supabase/migrations.
--
-- Deletes:  holders and everything attached to them (chassis, renewals, status history, transfers,
--           payments, violations), pre-registrations, the activity log, and the MTOP number counters.
--           IDs and MTOP numbers start again from 1.
--           Every photo in the "holder-photos" bucket (they are named <holder id>.jpg, so a leftover
--           1.jpg would otherwise appear on the next holder that gets ID 1).
-- Keeps:    the tables and functions, logins and roles (mtpfms_roles), associations, barangays.
--
-- If anything fails, nothing is deleted.

begin;

-- What is about to go (shown in the results panel).
select 'holders' as table_name, count(*) from public.holders
union all select 'pre_registrations', count(*) from public.pre_registrations
union all select 'holder_payments',   count(*) from public.holder_payments
union all select 'holder_violations', count(*) from public.holder_violations
union all select 'activity_log',      count(*) from public.activity_log
union all select 'photos',            count(*) from storage.objects where bucket_id = 'holder-photos';

-- Photos. Newer Supabase projects block deleting from storage.objects in SQL unless this setting is on
-- for the transaction; older projects ignore it. The photos disappear from the app and the Storage page.
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'holder-photos';

-- TRUNCATE skips the row triggers (archive guard, payment guard, activity logging),
-- so nothing gets re-logged while the data is removed.
truncate table
  public.holder_violations,
  public.holder_payments,
  public.holder_transfers,
  public.holder_status_history,
  public.holder_renewals,
  public.holder_chassis,
  public.pre_registrations,
  public.holders,
  public.mtop_counters,
  public.activity_log
restart identity;

commit;

-- Check: every count should be 0, associations and barangays should still be filled.
select 'holders' as table_name, count(*) from public.holders
union all select 'pre_registrations', count(*) from public.pre_registrations
union all select 'activity_log',      count(*) from public.activity_log
union all select 'photos',            count(*) from storage.objects where bucket_id = 'holder-photos'
union all select 'associations (kept)', count(*) from public.associations
union all select 'barangays (kept)',    count(*) from public.barangays
union all select 'logins with a role (kept)', count(*) from public.mtpfms_roles;
