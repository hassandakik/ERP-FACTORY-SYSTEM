-- Uploaded pictures (worker photos, bale photos, product images and customer
-- logos) are kept in the database.
--
-- Until now they were written only to the server's own disk. That disk is
-- emptied by every deploy and is not shared between two running servers, so a
-- picture disappeared after the next release. Documents already keep a copy in
-- the database; this table does the same for pictures.
--
-- storage_key is the folder and generated file name, as in the picture's
-- address: 'workers/1700000000000-ab12.png'.
--
-- New table only: no existing row or table is read, rewritten or locked beyond
-- the short lock the foreign key to companies needs.
CREATE TABLE public.uploaded_images (
  company_id integer NOT NULL,
  storage_key text NOT NULL,
  mime_type text NOT NULL,
  content bytea NOT NULL,
  uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT uploaded_images_pkey PRIMARY KEY (company_id, storage_key),
  CONSTRAINT uploaded_images_company_id_fkey FOREIGN KEY (company_id)
    REFERENCES public.companies(id) ON DELETE RESTRICT
);

ALTER TABLE public.uploaded_images ENABLE ROW LEVEL SECURITY;

CREATE POLICY uploaded_images_company_scope_policy ON public.uploaded_images
  USING ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]))
  WITH CHECK ((SELECT erp_company_scope_maintenance_enabled())
    OR company_id = (SELECT erp_current_company_id())
    OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
