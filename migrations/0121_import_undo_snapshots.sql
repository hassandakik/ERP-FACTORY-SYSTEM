-- "Undo last import" of the container tracking sheets is kept in the database.
--
-- Until now the values an import replaced were held in the memory of the
-- server that ran it, so a deploy or a second running server lost the undo.
--
-- Rows are short-lived: an undo works for 2 hours and once, and each new
-- import removes the expired rows. They must never block deleting a company,
-- so they go with it.
--
-- New table only: no existing row or table is read, rewritten or locked beyond
-- the short lock the foreign key to companies needs.
CREATE TABLE public.import_undo_snapshots (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  company_id integer NOT NULL,
  kind text NOT NULL,
  changes jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT import_undo_snapshots_pkey PRIMARY KEY (id),
  CONSTRAINT import_undo_snapshots_kind_check CHECK (kind IN ('git-containers', 'sp-tracking')),
  CONSTRAINT import_undo_snapshots_company_id_fkey FOREIGN KEY (company_id)
    REFERENCES public.companies(id) ON DELETE CASCADE
);

CREATE INDEX import_undo_snapshots_company_id_idx ON public.import_undo_snapshots USING btree (company_id);
CREATE INDEX import_undo_snapshots_created_at_idx ON public.import_undo_snapshots USING btree (created_at);

ALTER TABLE public.import_undo_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY import_undo_snapshots_company_scope_policy ON public.import_undo_snapshots
  USING ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
