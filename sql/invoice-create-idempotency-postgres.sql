BEGIN;
CREATE TABLE invoice_data.invoice_create_requests (
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  request_key text NOT NULL,
  request_hash text NOT NULL,
  -- Retain a tombstone after deleting a draft so an old retry cannot recreate it.
  invoice_id integer NOT NULL,
  PRIMARY KEY (owner_id, request_key)
);
ALTER TABLE invoice_data.invoice_create_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_create_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY create_request_owner ON invoice_data.invoice_create_requests
  FOR ALL TO invoice_app USING (owner_id = invoice_data.current_owner())
  WITH CHECK (owner_id = invoice_data.current_owner());
GRANT SELECT, INSERT ON invoice_data.invoice_create_requests TO invoice_app;
COMMIT;