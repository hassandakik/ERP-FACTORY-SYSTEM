-- Phase 5: personal, company-scoped Web Push mutes, with no change to the in-app inbox.
CREATE TABLE notification_push_preferences (
  user_id varchar(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id integer NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  mute_all boolean NOT NULL DEFAULT false,
  mute_erp boolean NOT NULL DEFAULT false,
  mute_factory boolean NOT NULL DEFAULT false,
  updated_at timestamp NOT NULL DEFAULT now(),
  CONSTRAINT notification_push_preferences_pkey PRIMARY KEY (user_id, company_id)
);
