ALTER TABLE public.factory_attendance_devices
  ADD COLUMN provisioning jsonb NOT NULL DEFAULT '{}'::jsonb;
