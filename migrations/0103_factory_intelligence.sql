-- Factory owner-intelligence settings and saved analysis (non-posting metadata only).
-- Additive: no existing table, row, balance or trigger is touched, and nothing here is read by a posting.

CREATE TABLE public.factory_intelligence_settings (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  switches jsonb NOT NULL DEFAULT '{}'::jsonb,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision integer NOT NULL DEFAULT 0,
  updated_by text,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fis_company_uq UNIQUE (company_id),
  CONSTRAINT fis_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
ALTER TABLE public.factory_intelligence_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_settings_company_scope_policy ON public.factory_intelligence_settings
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_setting_events (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  action text NOT NULL,
  changed_by text NOT NULL,
  changed_by_name text NOT NULL,
  changes jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fise_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
CREATE INDEX fise_company_time_idx ON public.factory_intelligence_setting_events (company_id, created_at DESC);
ALTER TABLE public.factory_intelligence_setting_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_setting_events FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_setting_events_company_scope_policy ON public.factory_intelligence_setting_events
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_preferences (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  user_id text NOT NULL,
  feature text NOT NULL,
  preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fip_user_feature_uq UNIQUE (company_id, user_id, feature),
  CONSTRAINT fip_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
ALTER TABLE public.factory_intelligence_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_preferences_company_scope_policy ON public.factory_intelligence_preferences
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_scenarios (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  feature text NOT NULL,
  name text NOT NULL,
  payload jsonb NOT NULL,
  created_by text NOT NULL,
  created_by_name text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fisc_name_ck CHECK (btrim(name) <> ''::text),
  CONSTRAINT fisc_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX fisc_feature_name_uidx ON public.factory_intelligence_scenarios (company_id, feature, lower(name));
ALTER TABLE public.factory_intelligence_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_scenarios FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_scenarios_company_scope_policy ON public.factory_intelligence_scenarios
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_targets (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  dimension text NOT NULL,
  dimension_key text NOT NULL DEFAULT ''::text,
  period text NOT NULL,
  target_kg numeric(15,3),
  target_bales numeric(12,2),
  effective_from date NOT NULL,
  effective_to date,
  created_by text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fit_dimension_ck CHECK (dimension = ANY (ARRAY['factory'::text, 'item'::text, 'category'::text, 'grade'::text, 'worker'::text, 'machine'::text, 'department'::text, 'mix_batch'::text])),
  CONSTRAINT fit_period_ck CHECK (period = ANY (ARRAY['hour'::text, 'day'::text, 'week'::text, 'month'::text])),
  CONSTRAINT fit_amount_ck CHECK (num_nonnulls(target_kg, target_bales) >= 1 AND COALESCE(target_kg, 0::numeric) >= 0::numeric AND COALESCE(target_bales, 0::numeric) >= 0::numeric),
  CONSTRAINT fit_dates_ck CHECK (effective_to IS NULL OR effective_to >= effective_from),
  CONSTRAINT fit_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
CREATE INDEX fit_lookup_idx ON public.factory_intelligence_targets (company_id, dimension, dimension_key, effective_from DESC);
ALTER TABLE public.factory_intelligence_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_targets FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_targets_company_scope_policy ON public.factory_intelligence_targets
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_observations (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  subject text NOT NULL,
  observed_on date NOT NULL,
  quantity_kg numeric(15,3),
  bales integer,
  value numeric(20,2),
  note text,
  created_by text NOT NULL,
  created_by_name text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fio_subject_ck CHECK (subject = ANY (ARRAY['raw_material'::text, 'table_balance'::text, 'finished_stock'::text])),
  CONSTRAINT fio_measure_ck CHECK (num_nonnulls(quantity_kg, bales, value) >= 1),
  CONSTRAINT fio_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
CREATE INDEX fio_subject_date_idx ON public.factory_intelligence_observations (company_id, subject, observed_on DESC);
ALTER TABLE public.factory_intelligence_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_observations FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_observations_company_scope_policy ON public.factory_intelligence_observations
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_intelligence_stock_reviews (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  article_code text NOT NULL,
  confirmed boolean NOT NULL DEFAULT true,
  note text,
  reviewed_by text NOT NULL,
  reviewed_by_name text NOT NULL,
  reviewed_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fisr_article_uq UNIQUE (company_id, article_code),
  CONSTRAINT fisr_company_fk FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
ALTER TABLE public.factory_intelligence_stock_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_intelligence_stock_reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_intelligence_stock_reviews_company_scope_policy ON public.factory_intelligence_stock_reviews
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
