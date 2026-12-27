-- Files sent in staff conversations are kept in the database.
--
-- Until now they were written only to the server's own disk, which every deploy
-- empties and which two running servers do not share, and no address served
-- them, so a sent file could not be opened.
--
-- New table only: no existing row or table is read, rewritten or locked.
-- Like direct_messages it belongs to users, not to a company.
CREATE TABLE public.chat_attachments (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  uploaded_by character varying NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL,
  content bytea NOT NULL,
  uploaded_at timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT chat_attachments_pkey PRIMARY KEY (id)
);

CREATE INDEX chat_attachments_uploaded_by_idx ON public.chat_attachments USING btree (uploaded_by);
