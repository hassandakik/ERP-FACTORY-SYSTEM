-- Expand only: legacy ledger rules and the previous release remain untouched.
CREATE TABLE public.party_account_whatsapp_rules (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  account_type text NOT NULL,
  account_id integer NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  whatsapp_chat_id text,
  send_on_payment boolean NOT NULL DEFAULT true,
  send_on_receipt boolean NOT NULL DEFAULT true,
  send_on_journal boolean NOT NULL DEFAULT true,
  created_at timestamp without time zone NOT NULL DEFAULT now(),
  updated_at timestamp without time zone NOT NULL DEFAULT now(),
  CONSTRAINT party_account_whatsapp_rules_company_account_unique UNIQUE (company_id, account_type, account_id)
);
CREATE INDEX party_account_whatsapp_rules_company_idx ON public.party_account_whatsapp_rules (company_id);
CREATE INDEX party_account_whatsapp_rules_account_idx ON public.party_account_whatsapp_rules (account_id);
