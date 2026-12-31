-- Storage for the HMD AI connector: sign-in state, its own audit log and one on/off switch.
--
-- The first two tables match schema/security-store.sql of the hmd-system-connector package.
-- Tokens are never stored: a record key is the hash of the secret it stands for.
--
-- None of the three belongs to a company, so they carry no company row security. Which companies
-- a person may read is decided from their ERP access on every request.
--
-- New tables only: no existing row or table is read, rewritten or locked. Nothing uses them until
-- a later release does.
CREATE TABLE public.hmd_connector_security_records (
  namespace text NOT NULL,
  record_key text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  updated_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  CONSTRAINT hmd_connector_security_records_pkey PRIMARY KEY (namespace, record_key),
  CONSTRAINT hmd_connector_security_records_namespace_check CHECK (namespace IN (
    'enrollment', 'browser_proof', 'code', 'family', 'access', 'refresh',
    'approval', 'approval_index', 'idempotency')),
  CONSTRAINT hmd_connector_security_records_key_check CHECK (
    (namespace = 'enrollment' AND record_key ~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$')
    OR (namespace <> 'enrollment' AND record_key ~ '^[A-Za-z0-9_-]{43}$')),
  CONSTRAINT hmd_connector_security_records_payload_check CHECK (jsonb_typeof(payload) = 'object')
);

-- Expired sign-in state is found by age.
CREATE INDEX hmd_connector_security_records_updated_at_idx
  ON public.hmd_connector_security_records USING btree (updated_at);

CREATE TABLE public.hmd_connector_security_audit (
  audit_id bigint GENERATED ALWAYS AS IDENTITY,
  event_payload jsonb NOT NULL,
  recorded_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
  CONSTRAINT hmd_connector_security_audit_pkey PRIMARY KEY (audit_id),
  CONSTRAINT hmd_connector_security_audit_payload_check CHECK (jsonb_typeof(event_payload) = 'object')
);

CREATE INDEX hmd_connector_security_audit_recorded_at_idx
  ON public.hmd_connector_security_audit USING btree (recorded_at);

-- The audit log is written once and never changed.
CREATE FUNCTION public.hmd_connector_audit_append_only() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'The AI connector audit log cannot be changed';
END $fn$;

CREATE TRIGGER hmd_connector_security_audit_append_only
  BEFORE UPDATE OR DELETE ON public.hmd_connector_security_audit
  FOR EACH ROW EXECUTE FUNCTION public.hmd_connector_audit_append_only();

-- One row for the whole system. Every server reads it on every connector request.
CREATE TABLE public.hmd_connector_switch (
  id smallint DEFAULT 1 NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  changed_by text,
  changed_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT hmd_connector_switch_pkey PRIMARY KEY (id),
  CONSTRAINT hmd_connector_switch_one_row_check CHECK (id = 1)
);

INSERT INTO public.hmd_connector_switch (id) VALUES (1);

REVOKE ALL ON public.hmd_connector_security_records, public.hmd_connector_security_audit,
  public.hmd_connector_switch FROM PUBLIC;
