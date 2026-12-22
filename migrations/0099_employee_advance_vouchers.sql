-- Factory employee advances post accounting entries: giving an advance posts a
-- Payment voucher (Dr employee / Cr cash) and a cash repayment a Receipt voucher
-- (Dr cash / Cr employee). Each row keeps its voucher. Advances recorded before
-- this have no voucher and keep their existing treatment.
ALTER TABLE public.employee_advances
  ADD COLUMN voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT;
ALTER TABLE public.employee_advance_repayments
  ADD COLUMN voucher_id integer REFERENCES public.vouchers(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX employee_advances_voucher_unique
  ON public.employee_advances (voucher_id) WHERE voucher_id IS NOT NULL;
CREATE UNIQUE INDEX employee_advance_repayments_voucher_unique
  ON public.employee_advance_repayments (voucher_id) WHERE voucher_id IS NOT NULL;
