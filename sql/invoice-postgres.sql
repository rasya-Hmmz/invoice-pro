BEGIN;
CREATE ROLE invoice_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA invoice_data;
REVOKE ALL ON SCHEMA invoice_data FROM PUBLIC;
GRANT USAGE ON SCHEMA invoice_data TO invoice_app;
CREATE FUNCTION invoice_data.current_owner() RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog
AS $$ SELECT nullif(current_setting('invoice.owner', true), '')::uuid $$;
REVOKE ALL ON FUNCTION invoice_data.current_owner() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION invoice_data.current_owner() TO invoice_app;

CREATE TABLE invoice_data.invoices (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  invoice_number text NOT NULL,
  client_name text NOT NULL, client_email text NOT NULL DEFAULT '', client_address text NOT NULL DEFAULT '',
  sender_name text NOT NULL DEFAULT '', sender_address text NOT NULL DEFAULT '', sender_contact text NOT NULL DEFAULT '',
  sender_logo text NOT NULL DEFAULT '', payment_info text NOT NULL DEFAULT '',
  issue_date text NOT NULL, due_date text NOT NULL, paid_date text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '',
  subtotal double precision NOT NULL DEFAULT 0, tax_rate double precision NOT NULL DEFAULT 0,
  tax_amount double precision NOT NULL DEFAULT 0, total double precision NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','paid','canceled','archived')),
  revision_of text NOT NULL DEFAULT '', canceled_at text NOT NULL DEFAULT '', cancel_reason text NOT NULL DEFAULT '',
  price_approved_at text NOT NULL DEFAULT '',
  price_audit text NOT NULL DEFAULT '',
  sender_country_code text NOT NULL DEFAULT '', client_country_code text NOT NULL DEFAULT '',
  created_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'),
  updated_at text NOT NULL DEFAULT to_char(now() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS'),
  UNIQUE (owner_id, id), UNIQUE (owner_id, invoice_number)
);
CREATE TABLE invoice_data.invoice_items (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  invoice_id integer NOT NULL, description text NOT NULL, quantity double precision NOT NULL,
  unit_price double precision NOT NULL, amount double precision NOT NULL, sort_order integer NOT NULL,
  FOREIGN KEY(owner_id,invoice_id) REFERENCES invoice_data.invoices(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE invoice_data.invoice_payments (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  invoice_id integer NOT NULL, amount_minor bigint NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 99999999999999),
  method text NOT NULL DEFAULT '', reference text NOT NULL DEFAULT '',
  paid_date text NOT NULL, request_key text, voided_at text NOT NULL DEFAULT '', void_reason text NOT NULL DEFAULT '',
  UNIQUE (owner_id,invoice_id,request_key),
  FOREIGN KEY(owner_id,invoice_id) REFERENCES invoice_data.invoices(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX ON invoice_data.invoices(owner_id, issue_date, id);
CREATE INDEX ON invoice_data.invoices(owner_id, revision_of);
CREATE INDEX ON invoice_data.invoice_items(owner_id, invoice_id);
CREATE INDEX ON invoice_data.invoice_payments(owner_id, invoice_id);
CREATE INDEX ON invoice_data.invoice_payments(owner_id, paid_date);

ALTER TABLE invoice_data.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_items FORCE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY invoice_owner ON invoice_data.invoices FOR ALL TO invoice_app USING (owner_id=invoice_data.current_owner()) WITH CHECK (owner_id=invoice_data.current_owner());
CREATE POLICY item_owner ON invoice_data.invoice_items FOR ALL TO invoice_app USING (owner_id=invoice_data.current_owner()) WITH CHECK (owner_id=invoice_data.current_owner());
CREATE POLICY payment_owner ON invoice_data.invoice_payments FOR ALL TO invoice_app USING (owner_id=invoice_data.current_owner()) WITH CHECK (owner_id=invoice_data.current_owner());
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA invoice_data TO invoice_app;
REVOKE DELETE ON invoice_data.invoices FROM invoice_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA invoice_data TO invoice_app;
COMMIT;