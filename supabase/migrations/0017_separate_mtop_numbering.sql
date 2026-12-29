-- 0017: tricycle (TODA) and pedicab (PODA) get their own MTOP numbering.
-- Run AFTER 0016. Safe to run more than once. Do not run 0015 or 0016 again after this one.
-- Tricycle 001 and Pedicab 001 can now both exist in the same year. Within one type a number is still used only once a year.
-- The website version from before this change keeps working: without a type, a number counts as Tricycle.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'pre_registrations' AND column_name = 'client_key') THEN
    RAISE EXCEPTION 'Run 0016_offline_pre_registration.sql first, then this file.';
  END IF;
END $$;

-- ========== 1. The type of each number ==========
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'pre_registrations' AND column_name = 'category') THEN
    ALTER TABLE public.pre_registrations ADD COLUMN category franchise_cat NOT NULL DEFAULT 'TODA';
    UPDATE public.pre_registrations p SET category = h.category FROM public.holders h WHERE h.id = p.holder_id;
  END IF;

  -- one counter per year AND type
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'mtop_counters' AND column_name = 'category') THEN
    ALTER TABLE public.mtop_counters ADD COLUMN category franchise_cat NOT NULL DEFAULT 'TODA';
    ALTER TABLE public.mtop_counters DROP CONSTRAINT mtop_counters_pkey;
    ALTER TABLE public.mtop_counters ADD PRIMARY KEY (year, category);
    -- an empty system starts both types at 001
    IF NOT EXISTS (SELECT 1 FROM public.holders) AND NOT EXISTS (SELECT 1 FROM public.pre_registrations) THEN
      DELETE FROM public.mtop_counters;
    END IF;
  END IF;
END $$;

ALTER TABLE public.pre_registrations DROP CONSTRAINT IF EXISTS pre_registrations_mtop_year_mtop_no_key;
CREATE UNIQUE INDEX IF NOT EXISTS pre_registrations_year_type_no_uq ON public.pre_registrations (mtop_year, category, mtop_no);

CREATE UNIQUE INDEX IF NOT EXISTS holders_mtop_year_type_uq
  ON public.holders (mtop_year, category, lower(btrim(mtop_no))) WHERE mtop_no IS NOT NULL;
DROP INDEX IF EXISTS public.holders_mtop_year_uq;

-- ========== 2. Is a number taken, within one type? ==========
DROP FUNCTION IF EXISTS public.mtop_owner(smallint, integer);
CREATE OR REPLACE FUNCTION public.mtop_owner(p_year smallint, p_type franchise_cat, p_no integer) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT name FROM (
    SELECT name FROM holders           WHERE mtop_year = p_year AND category = p_type AND mtop_int(mtop_no) = p_no
    UNION ALL
    SELECT name FROM pre_registrations WHERE mtop_year = p_year AND category = p_type AND mtop_no::int = p_no
  ) t LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.mtop_owner(smallint, franchise_cat, integer) FROM PUBLIC, anon, authenticated;

-- ========== 3. Automatic number: next free one of that type ==========
DROP FUNCTION IF EXISTS public.create_pre_registration(text);
CREATE OR REPLACE FUNCTION public.create_pre_registration(p_name text, p_type franchise_cat DEFAULT 'TODA')
RETURNS public.pre_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  y   smallint := extract(year FROM (now() AT TIME ZONE 'Asia/Manila'))::smallint;
  n   integer;
  rec public.pre_registrations;
BEGIN
  IF is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  IF btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'Name is required.'; END IF;
  IF p_type IS NULL THEN RAISE EXCEPTION 'Choose Tricycle or Pedicab.'; END IF;

  INSERT INTO mtop_counters(year, category, last_no) VALUES (y, p_type, 0) ON CONFLICT (year, category) DO NOTHING;
  -- the row lock makes two people pressing the button at the same moment wait for each other
  SELECT last_no INTO n FROM mtop_counters WHERE year = y AND category = p_type FOR UPDATE;
  LOOP
    n := n + 1;
    IF n > 999 THEN
      RAISE EXCEPTION 'All % MTOP numbers for % are used up.', CASE p_type WHEN 'PODA' THEN 'Pedicab' ELSE 'Tricycle' END, y;
    END IF;
    EXIT WHEN mtop_owner(y, p_type, n) IS NULL;
  END LOOP;
  UPDATE mtop_counters SET last_no = n WHERE year = y AND category = p_type;

  INSERT INTO pre_registrations(name, category, mtop_no, mtop_year, created_by, created_by_name)
  VALUES (btrim(p_name), p_type, lpad(n::text, 3, '0'), y, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_pre_registration(text, franchise_cat) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.create_pre_registration(text, franchise_cat) TO authenticated;

-- same as 0016, plus the type
DROP FUNCTION IF EXISTS public.pre_register(text, uuid);
CREATE OR REPLACE FUNCTION public.pre_register(p_name text, p_key uuid, p_type franchise_cat DEFAULT 'TODA')
RETURNS public.pre_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rec public.pre_registrations;
BEGIN
  IF is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  IF p_key IS NULL THEN RAISE EXCEPTION 'The entry has no key.'; END IF;

  -- the same entry sent twice at the same moment: the second one waits, then finds the first
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  SELECT * INTO rec FROM pre_registrations WHERE client_key = p_key AND created_by = auth.uid();
  IF FOUND THEN RETURN rec; END IF;

  rec := create_pre_registration(p_name, p_type);
  UPDATE pre_registrations SET client_key = p_key WHERE id = rec.id RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.pre_register(text, uuid, franchise_cat) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.pre_register(text, uuid, franchise_cat) TO authenticated;

-- ========== 4. Record a number issued on paper (super_admin only): same as 0015, plus the type ==========
DROP FUNCTION IF EXISTS public.record_offline_mtop(text, text, date);
CREATE OR REPLACE FUNCTION public.record_offline_mtop(p_name text, p_mtop text, p_date date, p_type franchise_cat DEFAULT 'TODA')
RETURNS public.pre_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  today date  := (now() AT TIME ZONE 'Asia/Manila')::date;
  cy  integer := extract(year FROM today)::integer;
  y   integer := extract(year FROM p_date)::integer;
  no_ text := btrim(coalesce(p_mtop, ''));
  who text;
  rec public.pre_registrations;
BEGIN
  IF is_super() IS NOT TRUE THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  IF btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'Name is required.'; END IF;
  IF p_type IS NULL THEN RAISE EXCEPTION 'Choose Tricycle or Pedicab.'; END IF;
  IF no_ !~ '^[0-9]{3}$' OR no_ = '000' THEN RAISE EXCEPTION 'MTOP No. must be 3 digits, from 001 to 999.'; END IF;
  IF p_date IS NULL THEN RAISE EXCEPTION 'Date is required.'; END IF;
  IF p_date > today THEN RAISE EXCEPTION 'The date cannot be in the future.'; END IF;
  IF y < cy - 1 THEN RAISE EXCEPTION 'The date must be in % or %.', cy - 1, cy; END IF;

  -- same lock as the automatic numbering, so both can never take one number
  INSERT INTO mtop_counters(year, category, last_no) VALUES (y, p_type, 0) ON CONFLICT (year, category) DO NOTHING;
  PERFORM 1 FROM mtop_counters WHERE year = y AND category = p_type FOR UPDATE;
  who := mtop_owner(y::smallint, p_type, no_::int);
  IF who IS NOT NULL THEN
    RAISE EXCEPTION '% MTOP No. % of % is already used by %.', CASE p_type WHEN 'PODA' THEN 'Pedicab' ELSE 'Tricycle' END, no_, y, who;
  END IF;

  -- 'seen': the encoder typed it, so it must not ring the encoder's own bell
  INSERT INTO pre_registrations(name, category, mtop_no, mtop_year, status, seen_at, source, issued_on, created_by, created_by_name)
  VALUES (btrim(p_name), p_type, no_, y, 'seen', now(), 'manual', p_date, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_offline_mtop(text, text, date, franchise_cat) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.record_offline_mtop(text, text, date, franchise_cat) TO authenticated;

-- ========== 5. A holder's number completes, or is listed under, its own type ==========
CREATE OR REPLACE FUNCTION public.complete_pre_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF new.mtop_no IS NOT NULL THEN
    UPDATE pre_registrations SET status = 'completed', holder_id = new.id
     WHERE mtop_year = new.mtop_year AND category = new.category AND mtop_no = btrim(new.mtop_no) AND status IN ('new','seen');
  END IF;
  RETURN NULL;
END $$;

-- same as 0015, plus the type. The app also calls it when a holder moves between TODA and PODA.
CREATE OR REPLACE FUNCTION public.list_holder_mtop(p_holder bigint)
RETURNS public.pre_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  h   public.holders;
  n   integer;
  rec public.pre_registrations;
BEGIN
  IF is_super() IS NOT TRUE THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO h FROM holders WHERE id = p_holder;
  IF NOT FOUND THEN RAISE EXCEPTION 'Holder not found.'; END IF;
  n := mtop_int(h.mtop_no);
  IF n IS NULL OR n = 0 THEN RETURN NULL; END IF;

  INSERT INTO mtop_counters(year, category, last_no) VALUES (h.mtop_year, h.category, 0) ON CONFLICT (year, category) DO NOTHING;
  PERFORM 1 FROM mtop_counters WHERE year = h.mtop_year AND category = h.category FOR UPDATE;

  SELECT * INTO rec FROM pre_registrations WHERE mtop_year = h.mtop_year AND category = h.category AND mtop_no::int = n;
  IF FOUND THEN
    IF rec.holder_id IS DISTINCT FROM h.id THEN
      RAISE EXCEPTION 'MTOP No. % is already in Pre-Registration under %.', h.mtop_no, rec.name;
    END IF;
    RETURN rec;   -- already listed: a completed pre-registration, or a second call
  END IF;

  -- the number or type on the holder was corrected: correct its manual entry instead of adding another
  UPDATE pre_registrations SET mtop_no = lpad(n::text, 3, '0'), mtop_year = h.mtop_year, category = h.category, name = h.name
   WHERE id = (SELECT max(id) FROM pre_registrations WHERE holder_id = h.id AND source = 'manual')
  RETURNING * INTO rec;
  IF FOUND THEN RETURN rec; END IF;

  INSERT INTO pre_registrations(name, category, mtop_no, mtop_year, status, seen_at, source, issued_on, holder_id, created_by, created_by_name)
  VALUES (h.name, h.category, lpad(n::text, 3, '0'), h.mtop_year, 'completed', now(), 'manual', h.issued_on, h.id, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;

-- ========== 6. Activity log wording: same as 0015, plus the type ==========
CREATE OR REPLACE FUNCTION public.log_pre_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text; no_ text;
BEGIN
  IF tg_op = 'DELETE' THEN   -- the holder was permanently deleted: keep the entry, drop the name
    UPDATE activity_log SET detail = jsonb_build_object('redacted', true)
     WHERE table_name = 'pre_registrations' AND row_id = old.id;
    RETURN NULL;
  END IF;
  no_ := ' (' || CASE new.category WHEN 'PODA' THEN 'Pedicab' ELSE 'Tricycle' END || ' MTOP ' || new.mtop_no || ')';
  IF tg_op = 'INSERT' THEN
    IF new.holder_id IS NOT NULL THEN RETURN NULL; END IF;   -- typed on the holder form: the holder's own entry is enough
    t := CASE WHEN new.source = 'manual' THEN 'Recorded offline MTOP for ' ELSE 'Pre-registered ' END || new.name || no_;
  ELSIF new.status = 'completed' AND old.status <> 'completed' THEN
    t := 'Completed pre-registration of ' || new.name || no_;
  ELSIF new.status = 'cancelled' AND old.status <> 'cancelled' THEN
    t := 'Discarded pre-registration of ' || new.name || no_;
  ELSE
    RETURN NULL;             -- 'seen' is only the notification bell
  END IF;
  INSERT INTO activity_log(action, table_name, row_id, detail)
  VALUES ('PREREG', 'pre_registrations', new.id, jsonb_build_object('text', t, 'name', new.name));
  RETURN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
