-- Clearing a staff conversation hides it only for the person who cleared it.
--
-- Until now clearing deleted the messages for both people. One row per person
-- and partner records the newest message that person has cleared; messages up to
-- it are hidden from them and stay visible to the partner. The server deletes a
-- message once both people have cleared it.
--
-- New table only: no existing row or table is read, rewritten or locked.
-- Like direct_messages it belongs to users, not to a company.
CREATE TABLE public.direct_message_clears (
  user_id character varying NOT NULL,
  partner_id character varying NOT NULL,
  cleared_through_id integer NOT NULL,
  cleared_at timestamp without time zone DEFAULT now() NOT NULL,
  CONSTRAINT direct_message_clears_pkey PRIMARY KEY (user_id, partner_id)
);
