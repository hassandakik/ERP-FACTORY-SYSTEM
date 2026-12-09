-- Linked offload Suspend/Restore (hold) marks the receipt's own local charge
-- voucher optional and posts it again on restore. Only the optional flag may
-- change, only for a linked receipt's local charge voucher, and only when the
-- hold workflow names that voucher in a transaction-local setting.
-- No existing rows are changed by this migration.
CREATE OR REPLACE FUNCTION public.properties_guard_historical_posted_voucher()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='UPDATE'
    AND OLD.id::text = ANY(string_to_array(COALESCE(current_setting('app.linked_receipt_hold_voucher_ids', true),''),','))
    AND EXISTS(SELECT 1 FROM public.intercompany_destination_receipts d WHERE d.local_charge_voucher_id=OLD.id)
    AND (to_jsonb(NEW)-'optional') = (to_jsonb(OLD)-'optional')
    AND NEW.optional IS DISTINCT FROM OLD.optional THEN
   RETURN NEW;
 END IF;
 IF TG_OP<>'INSERT' AND public.properties_historical_posted_voucher(OLD.id) THEN RAISE EXCEPTION 'Historical conversion/adjustment voucher is immutable'; END IF;
 IF TG_OP<>'DELETE' AND public.properties_historical_posted_voucher(NEW.reversal_of_voucher_id) THEN RAISE EXCEPTION 'Use reviewed historical adjustment instead of reversing conversion journals'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $fn$;
