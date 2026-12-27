-- 0014: a payment can be edited (payer, amount, MTOP No., OR No., date paid).
-- Run after 0010 and 0012. Safe to run more than once. No existing payment changes.
-- Still true: only the encoder (super_admin) can write payments, a voided payment stays as it is,
-- and payments cannot be deleted. Every edit is logged with the old and the new values.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_payment_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  edit text[] := ARRAY['payer_name','amount','mtop_no','or_no','paid_on'];
  void text[] := ARRAY['voided_on','void_reason'];
BEGIN
  IF old.voided_on IS NOT NULL THEN RAISE EXCEPTION 'This payment is already voided.'; END IF;
  IF (to_jsonb(new) - edit - void) IS DISTINCT FROM (to_jsonb(old) - edit - void) THEN
    RAISE EXCEPTION 'Only the payer, amount, MTOP No., OR No. and date of a payment can be changed.';
  END IF;
  IF new.voided_on IS NOT NULL AND (to_jsonb(new) - void) IS DISTINCT FROM (to_jsonb(old) - void) THEN
    RAISE EXCEPTION 'Edit or void a payment, not both at once.';
  END IF;
  IF nullif(btrim(new.payer_name), '') IS NULL AND old.payer_name IS NOT NULL THEN
    RAISE EXCEPTION 'Enter who paid.';
  END IF;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.log_payment_edit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n text; c text;
BEGIN
  c := concat_ws('; ',
    CASE WHEN new.or_no      IS DISTINCT FROM old.or_no      THEN 'OR no.: ' || old.or_no || ' → ' || new.or_no END,
    CASE WHEN new.amount     IS DISTINCT FROM old.amount     THEN 'amount: ₱' || to_char(old.amount, 'FM999,999,999,990.00') || ' → ₱' || to_char(new.amount, 'FM999,999,999,990.00') END,
    CASE WHEN new.paid_on    IS DISTINCT FROM old.paid_on    THEN 'date paid: ' || old.paid_on || ' → ' || new.paid_on END,
    CASE WHEN new.payer_name IS DISTINCT FROM old.payer_name THEN 'paid by: ' || coalesce(old.payer_name, '—') || ' → ' || coalesce(new.payer_name, '—') END,
    CASE WHEN new.mtop_no    IS DISTINCT FROM old.mtop_no    THEN 'MTOP: ' || coalesce(old.mtop_no, '—') || ' → ' || coalesce(new.mtop_no, '—') END);
  IF c = '' THEN RETURN null; END IF;
  SELECT name INTO n FROM holders WHERE id = new.holder_id;
  INSERT INTO activity_log(action, table_name, row_id, detail) VALUES ('EDIT_PAYMENT', 'holder_payments', new.id,
    jsonb_build_object('name', n, 'text', 'Edited payment OR ' || old.or_no || ' for ' || coalesce(n, '#' || new.holder_id) || ': ' || c));
  RETURN null;
END $$;
DROP TRIGGER IF EXISTS holder_payments_edit_log ON public.holder_payments;
CREATE TRIGGER holder_payments_edit_log AFTER UPDATE ON public.holder_payments
  FOR EACH ROW EXECUTE FUNCTION public.log_payment_edit();

COMMIT;
