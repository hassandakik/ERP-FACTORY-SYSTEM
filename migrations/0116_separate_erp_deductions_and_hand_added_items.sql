-- ERP employees and Factory workers are different people in different companies.
-- factory_worker_deductions.worker_id held either one and its foreign key only
-- accepted Factory worker numbers, so an ERP deduction was refused unless a
-- Factory worker of another company happened to have the employee's number.
--
-- An ERP deduction now names its employee in employee_id; worker_id is only a
-- Factory worker. Exactly one of them is set.
ALTER TABLE public.factory_worker_deductions
  ADD COLUMN employee_id integer REFERENCES public.employees(id),
  ALTER COLUMN worker_id DROP NOT NULL;

-- The row stays what it was (company, amount, date): only the column holding
-- the person's number changes, so the period guard is not asked about it.
ALTER TABLE public.factory_worker_deductions
  DISABLE TRIGGER factory_worker_deductions_management_period_guard;

DO $split$
DECLARE
  previous_scope text := coalesce(current_setting('app.company_scope_maintenance', true), '');
BEGIN
  PERFORM set_config('app.company_scope_maintenance', 'on', true);
  UPDATE public.factory_worker_deductions d
     SET employee_id = d.worker_id, worker_id = NULL
   WHERE d.payroll_id IS NULL
     AND EXISTS (SELECT 1 FROM public.employees e WHERE e.id = d.worker_id AND e.company_id = d.company_id)
     AND (d.erp_payroll_run_id IS NOT NULL
          OR NOT EXISTS (SELECT 1 FROM public.factory_workers w WHERE w.id = d.worker_id AND w.company_id = d.company_id));
  PERFORM set_config('app.company_scope_maintenance', previous_scope, true);
END
$split$;

ALTER TABLE public.factory_worker_deductions
  ENABLE TRIGGER factory_worker_deductions_management_period_guard;

ALTER TABLE public.factory_worker_deductions
  ADD CONSTRAINT factory_worker_deductions_one_person_check CHECK (num_nonnulls(worker_id, employee_id) = 1);
CREATE INDEX factory_worker_deductions_employee_idx ON public.factory_worker_deductions USING btree (employee_id);

-- Container verification refreshes its list from the container's own lines.
-- Items a person added by hand are marked, so the refresh keeps them.
ALTER TABLE public.supplier_container_loaded_items
  ADD COLUMN added_by_hand boolean DEFAULT false NOT NULL;
