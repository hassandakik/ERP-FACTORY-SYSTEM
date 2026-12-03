-- Preserve the original contractual Kwacha salary independently of the USD equivalent.
-- Existing USD salaries are deliberately not guessed or backfilled.
ALTER TABLE public.employees ADD COLUMN monthly_salary_zmw numeric(15,2);

-- Snapshot native gross, net and approved rate on newly generated payroll drafts.
ALTER TABLE public.erp_payroll_run_items ADD COLUMN native_salary_zmw numeric(18,2), ADD COLUMN native_net_pay_zmw numeric(18,2), ADD COLUMN salary_exchange_rate numeric(20,10);
