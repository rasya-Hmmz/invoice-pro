BEGIN;
ALTER TABLE invoice_data.invoices
  DROP CONSTRAINT invoices_status_check,
  ADD CONSTRAINT invoices_status_check CHECK (status IN ('draft','sent','paid','canceled','archived'));
REVOKE DELETE ON invoice_data.invoices FROM invoice_app;
COMMIT;