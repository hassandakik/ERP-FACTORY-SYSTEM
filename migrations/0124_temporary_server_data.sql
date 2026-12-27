-- Data one request leaves for a later one is kept in the database for a short
-- time: the file a WhatsApp link points to, and the rows of a long list that
-- the browser reads page by page.
--
-- Until now it lived in the memory of the server that made it, so a deploy or
-- a second running server lost the file or ended the list half-way.
--
-- The id is a hash, so a stored row does not reveal the link to its file. Rows
-- expire within an hour and each new one removes the expired ones.
--
-- New table only: no existing row or table is read, rewritten or locked.
CREATE TABLE public.temporary_server_data (
  id text NOT NULL,
  payload bytea NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  CONSTRAINT temporary_server_data_pkey PRIMARY KEY (id)
);

CREATE INDEX temporary_server_data_expires_at_idx ON public.temporary_server_data USING btree (expires_at);
