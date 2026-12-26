-- Apply after invoice-postgres.sql, as the migration owner (not invoice_app).
BEGIN;
CREATE TABLE invoice_data.catalog_items (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 240),
  price_minor bigint NOT NULL CHECK (price_minor BETWEEN 0 AND 99999999999900)
);
CREATE INDEX ON invoice_data.catalog_items(owner_id, name, id);
ALTER TABLE invoice_data.catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.catalog_items FORCE ROW LEVEL SECURITY;
CREATE POLICY catalog_owner ON invoice_data.catalog_items FOR ALL TO invoice_app
  USING (owner_id = invoice_data.current_owner())
  WITH CHECK (owner_id = invoice_data.current_owner());
GRANT SELECT, INSERT, UPDATE, DELETE ON invoice_data.catalog_items TO invoice_app;
COMMIT;
