-- Authenticator-app (TOTP) two-factor sign-in.
-- user_two_factor holds one encrypted secret per enrolled user and the last
-- time step accepted, so a code cannot be used twice. Recovery codes are
-- stored only as hashes and are single use. Adds tables only; no existing
-- record changes.
CREATE TABLE public.user_two_factor (
  user_id character varying PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  secret_ciphertext text NOT NULL,
  enabled_at timestamptz NOT NULL DEFAULT now(),
  last_used_step bigint NOT NULL DEFAULT 0
);

CREATE TABLE public.user_two_factor_recovery_codes (
  id serial PRIMARY KEY,
  user_id character varying NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_two_factor_recovery_codes_user_hash_key UNIQUE (user_id, code_hash)
);

DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_two_factor, public.user_two_factor_recovery_codes TO erp_app;
    GRANT USAGE, SELECT ON SEQUENCE public.user_two_factor_recovery_codes_id_seq TO erp_app;
  END IF;
END
$grant$;
