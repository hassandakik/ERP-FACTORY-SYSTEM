-- A bale can be on a loading (customer order) only once.
-- Rows that already repeat a bale on the same order are kept unchanged, so invoiced
-- totals stay as they are, and flagged legacy_duplicate for review: the earliest row
-- of each (order_id, bale_id) stays the live one. The unique index covers every
-- unflagged row, so no new copy can be added.
ALTER TABLE public.customer_order_bales
  ADD COLUMN legacy_duplicate boolean NOT NULL DEFAULT false;

UPDATE public.customer_order_bales cob
   SET legacy_duplicate = true
  FROM (
    SELECT id,
           row_number() OVER (PARTITION BY order_id, bale_id ORDER BY id) AS copy_number
      FROM public.customer_order_bales
  ) ranked
 WHERE ranked.id = cob.id
   AND ranked.copy_number > 1;

CREATE UNIQUE INDEX customer_order_bales_order_bale_unique
  ON public.customer_order_bales (order_id, bale_id)
  WHERE legacy_duplicate = false;
