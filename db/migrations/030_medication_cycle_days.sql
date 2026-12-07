-- Medicines taken only on some cycle days (api/_lib/medicine-cycle.ts):
-- cycle_day_from = first cycle day (1 = first day of the period),
-- cycle_day_to = last cycle day, NULL = until the next period starts.
-- Both NULL (every existing row) = every day, as before. Additive only.
ALTER TABLE medications ADD COLUMN IF NOT EXISTS cycle_day_from INTEGER;
ALTER TABLE medications ADD COLUMN IF NOT EXISTS cycle_day_to INTEGER;
