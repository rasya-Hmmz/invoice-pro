BEGIN;
ALTER TABLE invoice_data.invoices
  ADD COLUMN IF NOT EXISTS sender_country_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS client_country_code text NOT NULL DEFAULT '';
COMMIT;