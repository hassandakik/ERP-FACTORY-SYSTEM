-- Expand only. Individual access overrides: one person's Allow / Deny on a
-- role permission key in one company (shared/userAccessOverrides.ts).
-- No existing row changes; with no overrides every user keeps the access their
-- role gives them today.
CREATE TABLE public.user_feature_overrides (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  user_id varchar NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  enabled boolean NOT NULL,
  reason text,
  updated_by varchar,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT user_feature_overrides_feature_key_check CHECK (length(feature_key) BETWEEN 1 AND 100),
  CONSTRAINT user_feature_overrides_reason_check CHECK (reason IS NULL OR length(reason) <= 500)
);

CREATE UNIQUE INDEX user_feature_overrides_unique
  ON public.user_feature_overrides (company_id, user_id, feature_key);
CREATE INDEX user_feature_overrides_company_user_idx
  ON public.user_feature_overrides (company_id, user_id);
