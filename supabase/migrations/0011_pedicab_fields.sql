-- 0011: pedicab (PODA) details printed on the Pedicab Operator's Permit.
-- Run after 0010. Safe to run more than once, and safe while the live site is in use: it only adds columns.
-- All three are optional, so existing holders stay valid (the permit shows "—" until they are filled in).
-- The bike color uses the existing "color" column.
-- Nothing else needs changing: RLS policies, table grants, the activity log trigger and live updates
-- already cover new columns on holders.
ALTER TABLE public.holders ADD COLUMN IF NOT EXISTS sidecar_color text;
ALTER TABLE public.holders ADD COLUMN IF NOT EXISTS busina text CHECK (busina IN ('Present','Not present'));
ALTER TABLE public.holders ADD COLUMN IF NOT EXISTS ilaw   text CHECK (ilaw   IN ('Present','Not present'));

-- Let the API see the new columns right away.
NOTIFY pgrst, 'reload schema';
