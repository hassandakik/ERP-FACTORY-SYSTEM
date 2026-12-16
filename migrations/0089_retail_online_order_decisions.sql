-- Preserve each staff decision even if an approved reservation is later cancelled.
CREATE TABLE public.retail_online_order_decisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id integer NOT NULL,
  order_id uuid NOT NULL,
  actor_id varchar NOT NULL REFERENCES public.users(id),
  previous_status text NOT NULL CHECK (previous_status IN ('pending','approved')),
  decision text NOT NULL CHECK (decision IN ('approved','rejected','cancelled')),
  reason text CHECK (length(reason)<=500),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (company_id,order_id) REFERENCES public.retail_online_orders(company_id,id)
);
CREATE INDEX retail_online_order_decisions_history ON public.retail_online_order_decisions(company_id,order_id,id);
ALTER TABLE public.retail_online_order_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY retail_online_decision_scope ON public.retail_online_order_decisions
  USING (public.erp_company_scope_matches(company_id)) WITH CHECK (public.erp_company_scope_matches(company_id));
CREATE INDEX retail_online_order_staff_inbox ON public.retail_online_orders(company_id,created_at DESC,id DESC);
