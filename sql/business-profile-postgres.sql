-- Apply after invoice-postgres.sql. No existing invoice rows are modified.
BEGIN;

CREATE TABLE invoice_data.business_profiles (
  owner_id uuid PRIMARY KEY DEFAULT invoice_data.current_owner(),
  sender_name text NOT NULL DEFAULT '' CHECK (char_length(sender_name) <= 160),
  sender_address text NOT NULL DEFAULT '' CHECK (char_length(sender_address) <= 600),
  sender_contact text NOT NULL DEFAULT '' CHECK (char_length(sender_contact) <= 240),
  payment_info text NOT NULL DEFAULT '' CHECK (char_length(payment_info) <= 1000),
  sender_logo text NOT NULL DEFAULT '' CHECK (octet_length(sender_logo) <= 109250)
);

ALTER TABLE invoice_data.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.business_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY business_profile_owner ON invoice_data.business_profiles FOR ALL TO invoice_app
  USING (owner_id = invoice_data.current_owner()) WITH CHECK (owner_id = invoice_data.current_owner());
REVOKE ALL ON invoice_data.business_profiles FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON invoice_data.business_profiles TO invoice_app;

COMMIT;
