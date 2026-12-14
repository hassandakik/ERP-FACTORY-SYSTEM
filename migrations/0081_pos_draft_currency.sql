-- Drafts are not posted vouchers. Record their original display currency and quote without guessing legacy rows.
ALTER TABLE public.draft_pos_sales
  ADD COLUMN currency_code text,
  ADD COLUMN exchange_rate numeric(20,10);
ALTER TABLE public.draft_pos_sale_items
  ALTER COLUMN rate TYPE numeric(20,6);
