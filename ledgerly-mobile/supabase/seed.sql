-- ============================================================
-- LEDGERLY MOBILE LOCAL DATABASE SEED
-- ============================================================
-- Default seed data for mobile local development and test emulators.
-- Reference currencies are already populated by base migrations.

-- Example: Seed system reference currencies idempotently
INSERT INTO public.currencies (code, name, symbol, decimals) VALUES
  ('USD', 'US Dollar', '$', 2),
  ('EUR', 'Euro', '€', 2),
  ('GBP', 'British Pound', '£', 2),
  ('INR', 'Indian Rupee', '₹', 2),
  ('NPR', 'Nepalese Rupee', 'रू', 2),
  ('JPY', 'Japanese Yen', '¥', 0),
  ('CNY', 'Chinese Yuan', '¥', 2),
  ('AUD', 'Australian Dollar', 'A$', 2),
  ('CAD', 'Canadian Dollar', 'C$', 2),
  ('SGD', 'Singapore Dollar', 'S$', 2),
  ('AED', 'UAE Dirham', 'د.إ', 2)
ON CONFLICT (code) DO NOTHING;
