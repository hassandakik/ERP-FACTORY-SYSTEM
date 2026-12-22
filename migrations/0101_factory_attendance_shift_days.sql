-- Factory dated work schedules and approved attendance evidence.
-- Never changes a historical attendance or payroll record.
CREATE TABLE public.factory_attendance_shift_days (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  company_type text NOT NULL,
  worker_id integer,
  employee_id integer,
  employee_type text NOT NULL DEFAULT 'Employee'::text,
  work_date date NOT NULL,
  location_id integer NOT NULL,
  timezone text NOT NULL,
  shift_name text NOT NULL,
  day_kind text NOT NULL,
  start_minute integer NOT NULL,
  end_minute integer NOT NULL,
  grace_minutes integer NOT NULL DEFAULT 0,
  break_minutes integer NOT NULL DEFAULT 0,
  half_day_minutes integer NOT NULL DEFAULT 0,
  created_by text NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  approved_by text,
  approved_at timestamp with time zone,
  approval jsonb,
  CONSTRAINT fasd_company_fk FOREIGN KEY (company_id, company_type) REFERENCES companies(id, company_type) ON DELETE RESTRICT,
  CONSTRAINT fasd_location_fk FOREIGN KEY (company_id, location_id) REFERENCES locations(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fasd_worker_fk FOREIGN KEY (company_id, worker_id) REFERENCES factory_workers(company_id, id) ON DELETE RESTRICT,
  CONSTRAINT fasd_employee_fk FOREIGN KEY (company_id, employee_id, employee_type) REFERENCES employees(company_id, id, employee_type) ON DELETE RESTRICT,
  CONSTRAINT fasd_worker_day_uq UNIQUE (company_id, worker_id, work_date),
  CONSTRAINT fasd_employee_day_uq UNIQUE (company_id, employee_id, work_date),
  CONSTRAINT fasd_company_ck CHECK (company_type = ANY (ARRAY['factory'::text, 'factory_v2'::text])),
  CONSTRAINT fasd_person_ck CHECK (num_nonnulls(worker_id, employee_id) = 1),
  CONSTRAINT fasd_employee_type_ck CHECK (employee_type = 'Employee'::text),
  CONSTRAINT fasd_day_kind_ck CHECK (day_kind = ANY (ARRAY['work'::text, 'leave'::text, 'rest'::text, 'holiday'::text])),
  CONSTRAINT fasd_start_ck CHECK (start_minute >= 0 AND start_minute < 1440),
  CONSTRAINT fasd_end_ck CHECK (end_minute >= 0 AND end_minute < 1440 AND end_minute <> start_minute),
  CONSTRAINT fasd_grace_ck CHECK (grace_minutes >= 0 AND grace_minutes <= 180),
  CONSTRAINT fasd_break_ck CHECK (break_minutes >= 0 AND break_minutes <= 720),
  CONSTRAINT fasd_half_ck CHECK (half_day_minutes >= 0 AND half_day_minutes <= 1440),
  CONSTRAINT fasd_approval_ck CHECK (num_nonnulls(approved_by, approved_at, approval) = ANY (ARRAY[0, 3]))
);

CREATE INDEX fasd_company_date_idx ON public.factory_attendance_shift_days (company_id, work_date);
ALTER TABLE public.factory_attendance_shift_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_attendance_shift_days FORCE ROW LEVEL SECURITY;
CREATE POLICY factory_attendance_shift_days_company_scope_policy ON public.factory_attendance_shift_days
  USING ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[])) WITH CHECK ((SELECT erp_company_scope_maintenance_enabled()) OR company_id = (SELECT erp_current_company_id()) OR company_id = ANY ((SELECT erp_authorized_company_ids())::integer[]));
