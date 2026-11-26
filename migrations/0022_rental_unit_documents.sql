-- Rental attachments are independent of contracts, payments and vouchers.
-- Preserve them if a unit is archived; a hard unit deletion must be explicit.
CREATE TABLE public.property_unit_documents (
  id serial PRIMARY KEY,
  company_id integer NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  module text NOT NULL CHECK (module IN ('PROPERTIES', 'ERP', 'FACTORY')),
  unit_id integer NOT NULL REFERENCES public.property_units(id) ON DELETE RESTRICT,
  display_name text NOT NULL,
  original_name text NOT NULL,
  file_type text NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 26214400),
  file_data text NOT NULL,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);
CREATE INDEX property_unit_documents_scope_idx
  ON public.property_unit_documents (company_id, module, unit_id);
ALTER TABLE public.property_unit_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_unit_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY property_unit_documents_company_scope_policy ON public.property_unit_documents
  USING (public.erp_company_scope_matches(company_id))
  WITH CHECK (public.erp_company_scope_matches(company_id));
