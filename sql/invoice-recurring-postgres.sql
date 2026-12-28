BEGIN;
CREATE TABLE invoice_data.invoice_recurring_schedules (
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  source_id integer NOT NULL,
  source_number text NOT NULL,
  client_name text NOT NULL,
  frequency text NOT NULL CHECK (frequency IN ('weekly','monthly')),
  first_date text NOT NULL,
  next_date text NOT NULL,
  due_days integer NOT NULL CHECK (due_days >= 0),
  paused integer NOT NULL DEFAULT 0 CHECK (paused IN (0,1)),
  template text NOT NULL,
  PRIMARY KEY (owner_id, source_id),
  FOREIGN KEY (owner_id, source_id) REFERENCES invoice_data.invoices(owner_id, id)
);
CREATE TABLE invoice_data.invoice_recurring_runs (
  owner_id uuid NOT NULL DEFAULT invoice_data.current_owner(),
  source_id integer NOT NULL,
  occurrence_date text NOT NULL,
  invoice_id integer NOT NULL,
  PRIMARY KEY (owner_id, source_id, occurrence_date),
  UNIQUE (owner_id, invoice_id),
  FOREIGN KEY (owner_id, source_id) REFERENCES invoice_data.invoice_recurring_schedules(owner_id, source_id)
);
ALTER TABLE invoice_data.invoice_recurring_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_recurring_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_recurring_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_data.invoice_recurring_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY recurring_schedule_owner ON invoice_data.invoice_recurring_schedules FOR ALL TO invoice_app
  USING (owner_id = invoice_data.current_owner()) WITH CHECK (owner_id = invoice_data.current_owner());
CREATE POLICY recurring_run_owner ON invoice_data.invoice_recurring_runs FOR ALL TO invoice_app
  USING (owner_id = invoice_data.current_owner()) WITH CHECK (owner_id = invoice_data.current_owner());
GRANT SELECT, INSERT ON invoice_data.invoice_recurring_schedules TO invoice_app;
GRANT UPDATE (next_date, paused) ON invoice_data.invoice_recurring_schedules TO invoice_app;
GRANT SELECT, INSERT ON invoice_data.invoice_recurring_runs TO invoice_app;
COMMIT;
