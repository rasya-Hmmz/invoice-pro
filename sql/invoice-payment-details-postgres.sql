ALTER TABLE invoice_data.invoice_payments
  ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reference text NOT NULL DEFAULT '';
