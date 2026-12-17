-- One durable staff notification per committed online reservation.
CREATE TABLE public.retail_online_whatsapp_outbox (
  company_id integer NOT NULL,
  order_id uuid NOT NULL,
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 19000),
  state text NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued','sending','accepted','failed','uncertain','skipped')),
  chat_id text,
  instance_id text,
  provider_message_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  next_attempt_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  started_at timestamptz,
  finished_at timestamptz,
  result_code text,
  PRIMARY KEY (company_id,order_id),
  FOREIGN KEY (company_id,order_id) REFERENCES public.retail_online_orders(company_id,id),
  CHECK ((chat_id IS NULL) = (instance_id IS NULL)),
  CHECK (state <> 'accepted' OR provider_message_id IS NOT NULL)
);
CREATE INDEX retail_online_whatsapp_due ON public.retail_online_whatsapp_outbox(company_id,next_attempt_at)
  WHERE state='queued';
CREATE INDEX retail_online_whatsapp_stale ON public.retail_online_whatsapp_outbox(started_at)
  WHERE state='sending';
ALTER TABLE public.retail_online_whatsapp_outbox ENABLE ROW LEVEL SECURITY;
CREATE POLICY retail_online_whatsapp_scope ON public.retail_online_whatsapp_outbox
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));
