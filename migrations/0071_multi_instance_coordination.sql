-- Coordination state shared by every app instance (audit item 4.8,
-- docs/engineering/multi-instance.md). Neither table is tenant data.
--
-- scheduler_job_leases: one row per scheduled job. An instance runs a job tick
-- only after it takes the lease: no other instance holds an unexpired lease
-- (no overlap across instances) and, for clock-driven jobs, this tick's slot
-- has not already run (each scheduled minute runs once, however many
-- instances fire it). A crashed holder's lease expires; a running holder
-- renews it.
CREATE TABLE public.scheduler_job_leases (
  job_name text PRIMARY KEY,
  holder text NOT NULL,
  lease_until timestamptz NOT NULL,
  last_slot timestamptz,
  acquired_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz
);

-- rate_limit_counters: fixed-window hit counters for the request rate limiters,
-- so a limit is one budget across all instances rather than one per instance.
CREATE TABLE public.rate_limit_counters (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  reset_at timestamptz NOT NULL
);
CREATE INDEX rate_limit_counters_reset_at_idx ON public.rate_limit_counters (reset_at);

DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduler_job_leases, public.rate_limit_counters TO erp_app;
  END IF;
END
$grant$;
