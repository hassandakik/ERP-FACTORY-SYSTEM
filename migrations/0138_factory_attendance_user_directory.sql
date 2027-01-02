-- Only machine PIN/name metadata; no biometric templates, passwords or card identifiers.
ALTER TABLE public.factory_attendance_devices
  ADD COLUMN user_directory jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN directory_requested_at timestamp with time zone,
  ADD COLUMN directory_synced_at timestamp with time zone;
