BEGIN;
CREATE TABLE invoice_data.support_limits (bucket text PRIMARY KEY, expires_at timestamptz NOT NULL);
REVOKE ALL ON invoice_data.support_limits FROM PUBLIC, invoice_app;
CREATE FUNCTION invoice_data.reserve_report(client_key text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(364318, 1);
  DELETE FROM invoice_data.support_limits WHERE expires_at <= clock_timestamp();
  IF (SELECT count(*) FROM invoice_data.support_limits) >= 30 THEN RETURN false; END IF;
  INSERT INTO invoice_data.support_limits VALUES (client_key, clock_timestamp() + interval '1 minute') ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION invoice_data.reserve_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION invoice_data.reserve_report(text) TO invoice_app;
COMMIT;
