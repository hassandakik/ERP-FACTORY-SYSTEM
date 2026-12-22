-- Factory-only ZKTeco attendance foundation. No existing attendance or payroll data changes.

-- The migration runner owns the transaction. Devices remain disabled until authenticated enrollment.

CREATE UNIQUE INDEX fad_company_type_scope_uidx ON public.companies (id, company_type);

CREATE UNIQUE INDEX fad_worker_scope_uidx ON public.factory_workers (company_id, id);

CREATE UNIQUE INDEX fad_employee_scope_uidx ON public.employees (company_id, id, employee_type);

CREATE TABLE public.factory_attendance_devices (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  company_type text NOT NULL,
  location_id integer NOT NULL,
  serial_number text NOT NULL,
  name text NOT NULL,
  model text,
  firmware_version text,
  timezone text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  credential_hash text,
  last_seen_at timestamp with time zone,
  last_sync_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fad_serial_uq UNIQUE (serial_number),
  CONSTRAINT fad_scope_uq UNIQUE (company_id, id),
  CONSTRAINT fad_factory_company_fk FOREIGN KEY (company_id, company_type) REFERENCES companies(id, company_type) ON DELETE RESTRICT,
  CONSTRAINT fad_location_fk FOREIGN KEY (company_id, location_id) REFERENCES locations(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fad_factory_company_ck CHECK (company_type = ANY (ARRAY['factory'::text, 'factory_v2'::text])),
  CONSTRAINT fad_serial_ck CHECK (btrim(serial_number) <> ''::text),
  CONSTRAINT fad_timezone_ck CHECK (btrim(timezone) <> ''::text),
  CONSTRAINT fad_credential_ck CHECK (NOT enabled OR credential_hash IS NOT NULL)
);

CREATE INDEX fad_location_idx ON public.factory_attendance_devices (company_id, location_id);

ALTER TABLE public.factory_attendance_devices ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.factory_attendance_devices FORCE ROW LEVEL SECURITY;

CREATE POLICY factory_attendance_devices_company_scope_policy ON public.factory_attendance_devices
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_attendance_device_people (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  device_id integer NOT NULL,
  device_user_id text NOT NULL,
  worker_id integer,
  employee_id integer,
  employee_type text NOT NULL DEFAULT 'Employee'::text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT fadp_device_pin_uq UNIQUE (company_id, device_id, device_user_id),
  CONSTRAINT fadp_device_fk FOREIGN KEY (company_id, device_id) REFERENCES factory_attendance_devices(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fadp_worker_fk FOREIGN KEY (company_id, worker_id) REFERENCES factory_workers(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fadp_employee_fk FOREIGN KEY (company_id, employee_id, employee_type) REFERENCES employees(company_id, id, employee_type) ON DELETE RESTRICT,
  CONSTRAINT fadp_one_person_ck CHECK (num_nonnulls(worker_id, employee_id) = 1),
  CONSTRAINT fadp_employee_type_ck CHECK (employee_type = 'Employee'::text),
  CONSTRAINT fadp_pin_ck CHECK (btrim(device_user_id) <> ''::text)
);

CREATE INDEX fadp_worker_idx ON public.factory_attendance_device_people (company_id, worker_id);

CREATE INDEX fadp_employee_idx ON public.factory_attendance_device_people (company_id, employee_id);

ALTER TABLE public.factory_attendance_device_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.factory_attendance_device_people FORCE ROW LEVEL SECURITY;

CREATE POLICY factory_attendance_device_people_company_scope_policy ON public.factory_attendance_device_people
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));

CREATE TABLE public.factory_attendance_scan_events (
  id bigserial PRIMARY KEY,
  company_id integer NOT NULL,
  device_id integer NOT NULL,
  device_user_id text NOT NULL,
  location_id integer NOT NULL,
  device_timezone text NOT NULL,
  device_local_at timestamp without time zone NOT NULL,
  occurred_at timestamp with time zone,
  received_at timestamp with time zone NOT NULL DEFAULT now(),
  punch_state integer NOT NULL,
  verify_mode integer NOT NULL,
  work_code text NOT NULL DEFAULT ''::text,
  processed_at timestamp with time zone,
  CONSTRAINT fase_device_fk FOREIGN KEY (company_id, device_id) REFERENCES factory_attendance_devices(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fase_location_fk FOREIGN KEY (company_id, location_id) REFERENCES locations(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fase_event_uq UNIQUE (company_id, device_id, device_user_id, device_local_at, punch_state, verify_mode, work_code),
  CONSTRAINT fase_pin_ck CHECK (btrim(device_user_id) <> ''::text),
  CONSTRAINT fase_timezone_ck CHECK (btrim(device_timezone) <> ''::text)
);

CREATE INDEX fase_company_time_idx ON public.factory_attendance_scan_events (company_id, occurred_at);

CREATE INDEX fase_device_time_idx ON public.factory_attendance_scan_events (company_id, device_id, device_local_at);

CREATE INDEX fase_pending_idx ON public.factory_attendance_scan_events (company_id, processed_at, received_at);

ALTER TABLE public.factory_attendance_scan_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.factory_attendance_scan_events FORCE ROW LEVEL SECURITY;

CREATE POLICY factory_attendance_scan_events_company_scope_policy ON public.factory_attendance_scan_events
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
