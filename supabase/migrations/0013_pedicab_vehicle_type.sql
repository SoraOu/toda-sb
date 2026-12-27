-- 0013: allow "Pedicab" as a vehicle type.
-- Run after 0012. Safe to run more than once, and safe while the live site is in use:
-- it only widens the list of accepted values, so no existing record changes.
BEGIN;
ALTER TABLE public.holders DROP CONSTRAINT IF EXISTS holders_vehicle_type_check;
ALTER TABLE public.holders ADD CONSTRAINT holders_vehicle_type_check
  CHECK (vehicle_type IN ('Tricycle','Pedicab','Tribike','Other'));
COMMIT;
