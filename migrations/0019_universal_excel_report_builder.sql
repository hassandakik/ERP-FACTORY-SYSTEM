-- 0019_universal_excel_report_builder.sql
-- Additive report metadata only. No existing accounting, inventory, or permission rows are changed.
-- Every relationship between report records carries the owning company ID.
-- Files are private storage references, never public URLs or workbook bytes.

CREATE TABLE report_templates (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived boolean NOT NULL DEFAULT false,
  retention_days integer NOT NULL DEFAULT 365,
  CONSTRAINT report_templates_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_templates_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_templates_name_ck CHECK (char_length(name) >= 1 AND char_length(name) <= 200),
  CONSTRAINT report_templates_retention_ck CHECK (retention_days >= 1 AND retention_days <= 3650)
);
CREATE INDEX report_templates_name_idx ON report_templates (company_id, name);
ALTER TABLE report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY report_templates_company_scope_policy ON report_templates
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_artifacts (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  storage_key text NOT NULL,
  filename text NOT NULL,
  size_bytes integer NOT NULL,
  sha256 text NOT NULL,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  deleted_at timestamptz,
  CONSTRAINT report_artifacts_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_artifacts_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_artifacts_storage_key_uq UNIQUE (storage_key),
  CONSTRAINT report_artifacts_kind_ck CHECK (kind = ANY (ARRAY['template'::text, 'generated'::text])),
  CONSTRAINT report_artifacts_size_ck CHECK (size_bytes > 0),
  CONSTRAINT report_artifacts_sha_ck CHECK (sha256 ~ '^[0-9a-f]{64}$'::text),
  CONSTRAINT report_artifacts_expiry_ck CHECK (expires_at IS NULL OR expires_at > created_at)
);
CREATE INDEX report_artifacts_expiry_idx ON report_artifacts (expires_at);
ALTER TABLE report_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_artifacts FORCE ROW LEVEL SECURITY;
CREATE POLICY report_artifacts_company_scope_policy ON report_artifacts
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_template_versions (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL,
  version_no integer NOT NULL,
  state text NOT NULL DEFAULT 'draft',
  definition_version integer NOT NULL DEFAULT 1,
  definition jsonb NOT NULL,
  source_artifact_id uuid,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT report_template_versions_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_template_versions_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_template_versions_template_fk FOREIGN KEY (company_id, template_id) REFERENCES report_templates(company_id, id),
  CONSTRAINT report_template_versions_artifact_fk FOREIGN KEY (company_id, source_artifact_id) REFERENCES report_artifacts(company_id, id),
  CONSTRAINT report_template_versions_version_uq UNIQUE (company_id, template_id, version_no),
  CONSTRAINT report_template_versions_template_id_uq UNIQUE (company_id, template_id, id),
  CONSTRAINT report_template_versions_version_ck CHECK (version_no > 0 AND definition_version > 0),
  CONSTRAINT report_template_versions_definition_ck CHECK (jsonb_typeof(definition) = 'object'::text),
  CONSTRAINT report_template_versions_state_ck CHECK (state = ANY (ARRAY['draft'::text, 'published'::text])),
  CONSTRAINT report_template_versions_publish_ck CHECK (state = 'draft'::text AND published_at IS NULL OR state = 'published'::text AND published_at IS NOT NULL)
);
ALTER TABLE report_template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_template_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY report_template_versions_company_scope_policy ON report_template_versions
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_account_groups (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived boolean NOT NULL DEFAULT false,
  CONSTRAINT report_account_groups_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_account_groups_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_account_groups_name_ck CHECK (char_length(name) >= 1 AND char_length(name) <= 200)
);
CREATE INDEX report_account_groups_name_idx ON report_account_groups (company_id, name);
ALTER TABLE report_account_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_account_groups FORCE ROW LEVEL SECURITY;
CREATE POLICY report_account_groups_company_scope_policy ON report_account_groups
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_account_group_members (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL,
  source_company_id integer NOT NULL,
  account_kind text NOT NULL,
  account_id integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_account_group_members_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_account_group_members_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_account_group_members_source_company_fk FOREIGN KEY (source_company_id) REFERENCES companies(id),
  CONSTRAINT report_account_group_members_group_fk FOREIGN KEY (company_id, group_id) REFERENCES report_account_groups(company_id, id),
  CONSTRAINT report_account_group_members_account_uq UNIQUE (company_id, group_id, source_company_id, account_kind, account_id),
  CONSTRAINT report_account_group_members_account_ck CHECK (account_id > 0),
  CONSTRAINT report_account_group_members_kind_ck CHECK (char_length(account_kind) > 0)
);
CREATE INDEX report_account_group_members_source_idx ON report_account_group_members (source_company_id, account_kind, account_id);
ALTER TABLE report_account_group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_account_group_members FORCE ROW LEVEL SECURITY;
CREATE POLICY report_account_group_members_company_scope_policy ON report_account_group_members
  USING (erp_company_scope_matches(company_id) AND erp_company_scope_matches(source_company_id)) WITH CHECK (erp_company_scope_matches(company_id) AND erp_company_scope_matches(source_company_id));

CREATE TABLE report_manual_input_history (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL,
  input_key text NOT NULL,
  revision integer NOT NULL,
  value jsonb NOT NULL,
  currency text,
  effective_at timestamptz NOT NULL,
  expires_at timestamptz,
  reason text NOT NULL,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_manual_input_history_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_manual_input_history_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_manual_input_history_template_fk FOREIGN KEY (company_id, template_id) REFERENCES report_templates(company_id, id),
  CONSTRAINT report_manual_input_history_revision_uq UNIQUE (company_id, template_id, input_key, revision),
  CONSTRAINT report_manual_input_history_revision_ck CHECK (revision > 0),
  CONSTRAINT report_manual_input_history_value_ck CHECK (jsonb_typeof(value) = 'object'::text),
  CONSTRAINT report_manual_input_history_expiry_ck CHECK (expires_at IS NULL OR expires_at > effective_at),
  CONSTRAINT report_manual_input_history_key_ck CHECK (char_length(input_key) > 0),
  CONSTRAINT report_manual_input_history_reason_ck CHECK (char_length(reason) > 0)
);
CREATE INDEX report_manual_input_history_effective_idx ON report_manual_input_history (company_id, template_id, input_key, effective_at);
ALTER TABLE report_manual_input_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_manual_input_history FORCE ROW LEVEL SECURITY;
CREATE POLICY report_manual_input_history_company_scope_policy ON report_manual_input_history
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_recipients (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  chat_id text NOT NULL,
  kind text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_recipients_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_recipients_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_recipients_chat_uq UNIQUE (company_id, chat_id),
  CONSTRAINT report_recipients_kind_ck CHECK (kind = ANY (ARRAY['individual'::text, 'group'::text])),
  CONSTRAINT report_recipients_chat_ck CHECK (char_length(chat_id) > 0)
);
ALTER TABLE report_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_recipients FORCE ROW LEVEL SECURITY;
CREATE POLICY report_recipients_company_scope_policy ON report_recipients
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_schedules (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL,
  version_id uuid NOT NULL,
  name text NOT NULL,
  timezone text NOT NULL,
  recurrence jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  next_run_at timestamptz,
  principal_user_id varchar NOT NULL,
  created_by varchar NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_schedules_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_schedules_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_schedules_version_fk FOREIGN KEY (company_id, template_id, version_id) REFERENCES report_template_versions(company_id, template_id, id),
  CONSTRAINT report_schedules_template_id_uq UNIQUE (company_id, template_id, id),
  CONSTRAINT report_schedules_recurrence_ck CHECK (jsonb_typeof(recurrence) = 'object'::text),
  CONSTRAINT report_schedules_next_run_ck CHECK (NOT enabled OR next_run_at IS NOT NULL)
);
CREATE INDEX report_schedules_due_idx ON report_schedules (enabled, next_run_at);
CREATE INDEX report_schedules_template_idx ON report_schedules (company_id, template_id);
ALTER TABLE report_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY report_schedules_company_scope_policy ON report_schedules
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_schedule_recipients (
  company_id integer NOT NULL,
  schedule_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_schedule_recipients_pkey PRIMARY KEY (company_id, schedule_id, recipient_id),
  CONSTRAINT report_schedule_recipients_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_schedule_recipients_schedule_fk FOREIGN KEY (company_id, schedule_id) REFERENCES report_schedules(company_id, id),
  CONSTRAINT report_schedule_recipients_recipient_fk FOREIGN KEY (company_id, recipient_id) REFERENCES report_recipients(company_id, id)
);
CREATE INDEX report_schedule_recipients_recipient_idx ON report_schedule_recipients (company_id, recipient_id);
ALTER TABLE report_schedule_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_schedule_recipients FORCE ROW LEVEL SECURITY;
CREATE POLICY report_schedule_recipients_company_scope_policy ON report_schedule_recipients
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_runs (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL,
  version_id uuid NOT NULL,
  schedule_id uuid,
  scheduled_for timestamptz,
  mode text NOT NULL,
  state text NOT NULL DEFAULT 'queued',
  principal_user_id varchar NOT NULL,
  cutoff_at timestamptz NOT NULL,
  timezone text NOT NULL,
  snapshot_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  artifact_id uuid,
  claim_token uuid,
  claim_expires_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_runs_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_runs_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_runs_version_fk FOREIGN KEY (company_id, template_id, version_id) REFERENCES report_template_versions(company_id, template_id, id),
  CONSTRAINT report_runs_schedule_fk FOREIGN KEY (company_id, template_id, schedule_id) REFERENCES report_schedules(company_id, template_id, id),
  CONSTRAINT report_runs_artifact_fk FOREIGN KEY (company_id, artifact_id) REFERENCES report_artifacts(company_id, id),
  CONSTRAINT report_runs_occurrence_uq UNIQUE (company_id, schedule_id, scheduled_for),
  CONSTRAINT report_runs_mode_ck CHECK (mode = ANY (ARRAY['preview'::text, 'manual'::text, 'scheduled'::text])),
  CONSTRAINT report_runs_state_ck CHECK (state = ANY (ARRAY['queued'::text, 'running'::text, 'validated'::text, 'blocked'::text, 'failed'::text])),
  CONSTRAINT report_runs_occurrence_ck CHECK (mode = 'scheduled'::text AND schedule_id IS NOT NULL AND scheduled_for IS NOT NULL OR mode <> 'scheduled'::text AND schedule_id IS NULL AND scheduled_for IS NULL),
  CONSTRAINT report_runs_snapshot_ck CHECK (jsonb_typeof(snapshot_metadata) = 'object'::text),
  CONSTRAINT report_runs_validated_ck CHECK (state <> 'validated'::text OR artifact_id IS NOT NULL),
  CONSTRAINT report_runs_lease_ck CHECK (claim_token IS NULL AND claim_expires_at IS NULL OR claim_token IS NOT NULL AND claim_expires_at IS NOT NULL)
);
CREATE INDEX report_runs_queue_idx ON report_runs (state, claim_expires_at, created_at);
CREATE INDEX report_runs_template_idx ON report_runs (company_id, template_id, created_at);
ALTER TABLE report_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_runs FORCE ROW LEVEL SECURITY;
CREATE POLICY report_runs_company_scope_policy ON report_runs
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_run_sources (
  company_id integer NOT NULL,
  run_id uuid NOT NULL,
  source_company_id integer NOT NULL,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT report_run_sources_pkey PRIMARY KEY (company_id, run_id, source_company_id),
  CONSTRAINT report_run_sources_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_run_sources_source_company_fk FOREIGN KEY (source_company_id) REFERENCES companies(id),
  CONSTRAINT report_run_sources_run_fk FOREIGN KEY (company_id, run_id) REFERENCES report_runs(company_id, id),
  CONSTRAINT report_run_sources_metadata_ck CHECK (jsonb_typeof(source_metadata) = 'object'::text)
);
ALTER TABLE report_run_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_run_sources FORCE ROW LEVEL SECURITY;
CREATE POLICY report_run_sources_company_scope_policy ON report_run_sources
  USING (erp_company_scope_matches(company_id) AND erp_company_scope_matches(source_company_id)) WITH CHECK (erp_company_scope_matches(company_id) AND erp_company_scope_matches(source_company_id));

CREATE TABLE report_run_validations (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  code text NOT NULL,
  severity text NOT NULL,
  worksheet_key text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_run_validations_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_run_validations_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_run_validations_run_fk FOREIGN KEY (company_id, run_id) REFERENCES report_runs(company_id, id),
  CONSTRAINT report_run_validations_severity_ck CHECK (severity = ANY (ARRAY['pass'::text, 'warning'::text, 'error'::text])),
  CONSTRAINT report_run_validations_details_ck CHECK (jsonb_typeof(details) = 'object'::text)
);
CREATE INDEX report_run_validations_run_idx ON report_run_validations (company_id, run_id, severity);
ALTER TABLE report_run_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_run_validations FORCE ROW LEVEL SECURITY;
CREATE POLICY report_run_validations_company_scope_policy ON report_run_validations
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_deliveries (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  chat_id_snapshot text NOT NULL,
  state text NOT NULL DEFAULT 'queued',
  claim_token uuid,
  claim_expires_at timestamptz,
  next_attempt_at timestamptz,
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_deliveries_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_deliveries_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_deliveries_run_fk FOREIGN KEY (company_id, run_id) REFERENCES report_runs(company_id, id),
  CONSTRAINT report_deliveries_recipient_fk FOREIGN KEY (company_id, recipient_id) REFERENCES report_recipients(company_id, id),
  CONSTRAINT report_deliveries_recipient_uq UNIQUE (company_id, run_id, recipient_id),
  CONSTRAINT report_deliveries_state_ck CHECK (state = ANY (ARRAY['queued'::text, 'sending'::text, 'accepted'::text, 'delivered'::text, 'failed'::text, 'uncertain'::text, 'blocked'::text])),
  CONSTRAINT report_deliveries_lease_ck CHECK (claim_token IS NULL AND claim_expires_at IS NULL OR claim_token IS NOT NULL AND claim_expires_at IS NOT NULL),
  CONSTRAINT report_deliveries_chat_ck CHECK (char_length(chat_id_snapshot) > 0)
);
CREATE INDEX report_deliveries_queue_idx ON report_deliveries (state, next_attempt_at, claim_expires_at);
ALTER TABLE report_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY report_deliveries_company_scope_policy ON report_deliveries
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_delivery_attempts (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  delivery_id uuid NOT NULL,
  attempt_no integer NOT NULL,
  outcome text NOT NULL DEFAULT 'started',
  provider_message_id text,
  error_code text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT report_delivery_attempts_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_delivery_attempts_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_delivery_attempts_delivery_fk FOREIGN KEY (company_id, delivery_id) REFERENCES report_deliveries(company_id, id),
  CONSTRAINT report_delivery_attempts_attempt_uq UNIQUE (company_id, delivery_id, attempt_no),
  CONSTRAINT report_delivery_attempts_attempt_ck CHECK (attempt_no > 0),
  CONSTRAINT report_delivery_attempts_outcome_ck CHECK (outcome = ANY (ARRAY['started'::text, 'accepted'::text, 'failed'::text, 'uncertain'::text]))
);
ALTER TABLE report_delivery_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_delivery_attempts FORCE ROW LEVEL SECURITY;
CREATE POLICY report_delivery_attempts_company_scope_policy ON report_delivery_attempts
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE TABLE report_audit_events (
  company_id integer NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  action text NOT NULL,
  actor_id varchar NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT report_audit_events_pkey PRIMARY KEY (company_id, id),
  CONSTRAINT report_audit_events_company_fk FOREIGN KEY (company_id) REFERENCES companies(id),
  CONSTRAINT report_audit_events_metadata_ck CHECK (jsonb_typeof(metadata) = 'object'::text)
);
CREATE INDEX report_audit_events_entity_idx ON report_audit_events (company_id, entity_type, entity_id, created_at);
ALTER TABLE report_audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY report_audit_events_company_scope_policy ON report_audit_events
  USING (erp_company_scope_matches(company_id)) WITH CHECK (erp_company_scope_matches(company_id));

CREATE FUNCTION report_reject_history_mutation() RETURNS trigger
LANGUAGE plpgsql AS $function$
BEGIN
  RAISE EXCEPTION 'REPORT_HISTORY_IMMUTABLE' USING ERRCODE = '23514';
END $function$;
CREATE TRIGGER report_manual_input_history_immutable_trg BEFORE DELETE OR UPDATE ON report_manual_input_history
  FOR EACH ROW EXECUTE FUNCTION report_reject_history_mutation();
CREATE TRIGGER report_audit_events_immutable_trg BEFORE DELETE OR UPDATE ON report_audit_events
  FOR EACH ROW EXECUTE FUNCTION report_reject_history_mutation();

CREATE FUNCTION report_protect_published_version() RETURNS trigger
LANGUAGE plpgsql AS $function$
BEGIN
  IF OLD.state = 'published' THEN
    RAISE EXCEPTION 'REPORT_VERSION_IMMUTABLE' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END $function$;
CREATE TRIGGER report_template_versions_immutable_trg BEFORE DELETE OR UPDATE ON report_template_versions
  FOR EACH ROW EXECUTE FUNCTION report_protect_published_version();

