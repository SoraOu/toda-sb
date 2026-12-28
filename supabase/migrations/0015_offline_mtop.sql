-- 0015: MTOP numbers issued on paper while the system was offline.
-- Run AFTER 0014. Safe to run more than once.
-- The rule stays: the cashier (admin) always gets the number automatically.
-- Only the encoder (super_admin) can record a number that was already given out on paper.

-- ========== 1. Mark where a number came from ==========
DO $$
DECLARE y smallint := extract(year FROM (now() AT TIME ZONE 'Asia/Manila'))::smallint;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'pre_registrations' AND column_name = 'source') THEN
    ALTER TABLE public.pre_registrations
      ADD COLUMN source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto','manual'));
    -- First run only: this year's numbering continues from where it is today, so old gaps are not handed out.
    INSERT INTO public.mtop_counters(year, last_no)
    SELECT y, coalesce(max(mtop_no::int), 0) FROM public.holders WHERE mtop_year = y AND mtop_no ~ '^[0-9]{3}$'
    ON CONFLICT (year) DO UPDATE SET last_no = greatest(mtop_counters.last_no, excluded.last_no);
  END IF;
END $$;

-- The date the paper number was given out (empty for automatic numbers).
ALTER TABLE public.pre_registrations ADD COLUMN IF NOT EXISTS issued_on date;

-- An admin sees their own rows plus every number recorded from paper.
DROP POLICY IF EXISTS pre_read ON public.pre_registrations;
CREATE POLICY pre_read ON public.pre_registrations FOR SELECT TO authenticated
  USING (is_super() OR (is_admin() AND (created_by = auth.uid() OR source = 'manual')));

-- ========== 2. Is a number taken? ==========
-- "45", "045", "0045" and "MTOP-045" are all number 45. Anything else gives NULL.
CREATE OR REPLACE FUNCTION public.mtop_int(p text) RETURNS integer
LANGUAGE sql IMMUTABLE AS $$
  SELECT substring(upper(btrim(p)) FROM '^(?:MTOP)?[ -]*0*([0-9]{1,3})$')::int
$$;

-- Who has this number in this year (NULL = free). Discarded numbers stay taken: they are never reused.
CREATE OR REPLACE FUNCTION public.mtop_owner(p_year smallint, p_no integer) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT name FROM (
    SELECT name FROM holders           WHERE mtop_year = p_year AND mtop_int(mtop_no) = p_no
    UNION ALL
    SELECT name FROM pre_registrations WHERE mtop_year = p_year AND mtop_no::int = p_no
  ) t LIMIT 1
$$;
REVOKE EXECUTE ON FUNCTION public.mtop_owner(smallint, integer) FROM PUBLIC, anon, authenticated;

-- ========== 3. Automatic number: next free one, skipping numbers already used ==========
-- Before, one high number typed by hand made the numbering jump past everything below it.
CREATE OR REPLACE FUNCTION public.create_pre_registration(p_name text)
RETURNS public.pre_registrations
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  y   smallint := extract(year FROM (now() AT TIME ZONE 'Asia/Manila'))::smallint;
  n   integer;
  rec public.pre_registrations;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not allowed.' USING ERRCODE = '42501'; END IF;
  IF btrim(coalesce(p_name, '')) = '' THEN RAISE EXCEPTION 'Name is required.'; END IF;

  INSERT INTO mtop_counters(year, last_no) VALUES (y, 0) ON CONFLICT (year) DO NOTHING;
  -- the row lock makes two people pressing the button at the same moment wait for each other
  SELECT last_no INTO n FROM mtop_counters WHERE year = y FOR UPDATE;
  LOOP
    n := n + 1;
    IF n > 999 THEN RAISE EXCEPTION 'All MTOP numbers for % are used up.', y; END IF;
    EXIT WHEN mtop_owner(y, n) IS NULL;
  END LOOP;
  UPDATE mtop_counters SET last_no = n WHERE year = y;

  INSERT INTO pre_registrations(name, mtop_no, mtop_year, created_by, created_by_name)
  VALUES (btrim(p_name), lpad(n::text, 3, '0'), y, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.create_pre_registration(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.create_pre_registration(text) TO authenticated;

-- ========== 4. Record a number issued on paper (super_admin only) ==========
-- The numbering year comes from the date. Last year is allowed too: a number given out in late December may be encoded in January.
CREATE OR REPLACE FUNCTION public.record_offline_mtop(p_name text, p_mtop text, p_date date)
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
  IF no_ !~ '^[0-9]{3}$' OR no_ = '000' THEN RAISE EXCEPTION 'MTOP No. must be 3 digits, from 001 to 999.'; END IF;
  IF p_date IS NULL THEN RAISE EXCEPTION 'Date is required.'; END IF;
  IF p_date > today THEN RAISE EXCEPTION 'The date cannot be in the future.'; END IF;
  IF y < cy - 1 THEN RAISE EXCEPTION 'The date must be in % or %.', cy - 1, cy; END IF;

  -- same lock as the automatic numbering, so both can never take one number
  INSERT INTO mtop_counters(year, last_no) VALUES (y, 0) ON CONFLICT (year) DO NOTHING;
  PERFORM 1 FROM mtop_counters WHERE year = y FOR UPDATE;
  who := mtop_owner(y::smallint, no_::int);
  IF who IS NOT NULL THEN RAISE EXCEPTION 'MTOP No. % of % is already used by %.', no_, y, who; END IF;

  -- 'seen': the encoder typed it, so it must not ring the encoder's own bell
  INSERT INTO pre_registrations(name, mtop_no, mtop_year, status, seen_at, source, issued_on, created_by, created_by_name)
  VALUES (btrim(p_name), no_, y, 'seen', now(), 'manual', p_date, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_offline_mtop(text, text, date) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.record_offline_mtop(text, text, date) TO authenticated;

-- ========== 5. A number typed on the holder form is listed in Pre-Registration too ==========
-- The app calls this after saving a holder whose number was typed by hand (not for CSV imports).
-- Numbers that are not 1 to 999 (old formats) cannot be listed: returns an empty row.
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

  INSERT INTO mtop_counters(year, last_no) VALUES (h.mtop_year, 0) ON CONFLICT (year) DO NOTHING;
  PERFORM 1 FROM mtop_counters WHERE year = h.mtop_year FOR UPDATE;

  SELECT * INTO rec FROM pre_registrations WHERE mtop_year = h.mtop_year AND mtop_no::int = n;
  IF FOUND THEN
    IF rec.holder_id IS DISTINCT FROM h.id THEN
      RAISE EXCEPTION 'MTOP No. % is already in Pre-Registration under %.', h.mtop_no, rec.name;
    END IF;
    RETURN rec;   -- already listed: a completed pre-registration, or a second call
  END IF;

  -- the number on the holder was corrected: correct its manual entry instead of adding another
  UPDATE pre_registrations SET mtop_no = lpad(n::text, 3, '0'), mtop_year = h.mtop_year, name = h.name
   WHERE id = (SELECT max(id) FROM pre_registrations WHERE holder_id = h.id AND source = 'manual')
  RETURNING * INTO rec;
  IF FOUND THEN RETURN rec; END IF;

  INSERT INTO pre_registrations(name, mtop_no, mtop_year, status, seen_at, source, issued_on, holder_id, created_by, created_by_name)
  VALUES (h.name, lpad(n::text, 3, '0'), h.mtop_year, 'completed', now(), 'manual', h.issued_on, h.id, auth.uid(), auth.jwt() ->> 'email')
  RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.list_holder_mtop(bigint) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.list_holder_mtop(bigint) TO authenticated;

-- ========== 6. Activity log wording (same as 0012, plus the paper entries) ==========
CREATE OR REPLACE FUNCTION public.log_pre_registration() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t text;
BEGIN
  IF tg_op = 'DELETE' THEN   -- the holder was permanently deleted: keep the entry, drop the name
    UPDATE activity_log SET detail = jsonb_build_object('redacted', true)
     WHERE table_name = 'pre_registrations' AND row_id = old.id;
    RETURN NULL;
  END IF;
  IF tg_op = 'INSERT' THEN
    IF new.holder_id IS NOT NULL THEN RETURN NULL; END IF;   -- typed on the holder form: the holder's own entry is enough
    t := CASE WHEN new.source = 'manual' THEN 'Recorded offline MTOP for ' ELSE 'Pre-registered ' END
         || new.name || ' (MTOP ' || new.mtop_no || ')';
  ELSIF new.status = 'completed' AND old.status <> 'completed' THEN
    t := 'Completed pre-registration of ' || new.name || ' (MTOP ' || new.mtop_no || ')';
  ELSIF new.status = 'cancelled' AND old.status <> 'cancelled' THEN
    t := 'Discarded pre-registration of ' || new.name || ' (MTOP ' || new.mtop_no || ')';
  ELSE
    RETURN NULL;             -- 'seen' is only the notification bell
  END IF;
  INSERT INTO activity_log(action, table_name, row_id, detail)
  VALUES ('PREREG', 'pre_registrations', new.id, jsonb_build_object('text', t, 'name', new.name));
  RETURN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
