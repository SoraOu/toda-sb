-- 0016: Pre-registrations entered while offline.
-- Run AFTER 0015. Safe to run more than once. Does not change existing records.
-- The app keeps the name on the computer and sends it when the internet is back. The MTOP No. is assigned then, by the
-- same automatic numbering as always. The key makes sure that sending the same entry twice registers it only once.

ALTER TABLE public.pre_registrations ADD COLUMN IF NOT EXISTS client_key uuid;
CREATE UNIQUE INDEX IF NOT EXISTS pre_registrations_client_key_uq ON public.pre_registrations (client_key);

CREATE OR REPLACE FUNCTION public.pre_register(p_name text, p_key uuid)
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

  rec := create_pre_registration(p_name);
  UPDATE pre_registrations SET client_key = p_key WHERE id = rec.id RETURNING * INTO rec;
  RETURN rec;
END $$;
REVOKE EXECUTE ON FUNCTION public.pre_register(text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.pre_register(text, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
