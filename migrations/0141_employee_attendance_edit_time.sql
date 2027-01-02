-- Preserve creation time and distinguish new scans from delayed earlier punches.
ALTER TABLE public.employee_attendance ADD COLUMN manual_edit_at timestamp with time zone;
