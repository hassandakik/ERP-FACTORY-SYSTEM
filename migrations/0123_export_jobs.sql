-- Background exports (the all-company ZIP and the Group Net Position workbook)
-- are kept in the database while someone waits for them.
--
-- Until now their progress and the finished file lived in the memory and on
-- the disk of the server that built them, so a deploy or a second running
-- server answered "not found" to the page that was waiting.
--
-- Rows are short-lived: each new export removes the ones that ended more than
-- 30 minutes ago. An export covers every company its starter may read, so a
-- row belongs to the person who started it, not to one company.
--
-- New table only: no existing row or table is read, rewritten or locked.
CREATE TABLE public.export_jobs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  started_by character varying NOT NULL,
  kind text NOT NULL,
  mode text NOT NULL,
  status text DEFAULT 'running' NOT NULL,
  file_name text NOT NULL,
  content_type text NOT NULL,
  steps jsonb DEFAULT '[]'::jsonb NOT NULL,
  error text,
  content bytea,
  size_bytes integer,
  started_at timestamp with time zone DEFAULT now() NOT NULL,
  heartbeat_at timestamp with time zone DEFAULT now() NOT NULL,
  finished_at timestamp with time zone,
  CONSTRAINT export_jobs_pkey PRIMARY KEY (id),
  CONSTRAINT export_jobs_kind_check CHECK (kind IN ('all-companies', 'workbook')),
  CONSTRAINT export_jobs_mode_check CHECK (mode IN ('download', 'email')),
  CONSTRAINT export_jobs_status_check CHECK (status IN ('running', 'done', 'failed'))
);

CREATE INDEX export_jobs_started_by_idx ON public.export_jobs USING btree (started_by);
