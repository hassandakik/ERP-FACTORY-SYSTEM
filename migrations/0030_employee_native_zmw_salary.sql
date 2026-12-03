-- Preserve the original contractual Kwacha salary independently of the USD equivalent.
-- Existing USD salaries are deliberately not guessed or backfilled.
ALTER TABLE public.employees ADD COLUMN monthly_salary_zmw numeric(15,2);
