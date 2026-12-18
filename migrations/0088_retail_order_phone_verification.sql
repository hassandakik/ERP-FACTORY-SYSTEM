-- Per-tenant, short-lived, rate-limited verification for guest checkout.
CREATE TABLE public.retail_online_phone_challenges (
  company_id integer NOT NULL REFERENCES public.companies(id),
  request_id uuid NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  code_hash text NOT NULL CHECK (length(code_hash)=64),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '5 minutes',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  verified_at timestamptz,
  consumed_at timestamptz,
  revoked_at timestamptz,
  PRIMARY KEY(company_id,request_id),
  CHECK (expires_at>created_at),
  CHECK (consumed_at IS NULL OR verified_at IS NOT NULL)
);
CREATE INDEX retail_online_phone_challenge_by_phone ON public.retail_online_phone_challenges(company_id,phone,created_at);
CREATE INDEX retail_online_phone_challenge_window ON public.retail_online_phone_challenges(company_id,created_at);
CREATE INDEX retail_online_phone_challenge_cleanup ON public.retail_online_phone_challenges(created_at);
ALTER TABLE public.retail_online_phone_challenges ENABLE ROW LEVEL SECURITY;
CREATE POLICY retail_online_phone_challenge_scope ON public.retail_online_phone_challenges
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));
