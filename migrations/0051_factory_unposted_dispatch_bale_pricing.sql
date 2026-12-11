-- Allow price-only edits of unposted bales in an open loading.
-- Preserve posted snapshots, signed/consolidated orders, and all ledger guards.
CREATE OR REPLACE FUNCTION public.factory_dispatch_guard_order_bale_evidence()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
    DECLARE
      old_company_id INTEGER;
      order_status TEXT;
      order_invoice_number TEXT;
      has_live BOOLEAN;
      is_posted_bale BOOLEAN;
    BEGIN
      IF TG_OP = 'INSERT' THEN
        SELECT company_id, status, invoice_number
          INTO old_company_id, order_status, order_invoice_number
          FROM customer_orders WHERE id = NEW.order_id;
        IF old_company_id IS NULL THEN RETURN NEW; END IF;
        -- Financially completed orders remain immutable. Earlier POSTED trucks do
        -- not lock future additions to an unfinished loading; existing posted
        -- bales, their prices, and their truck evidence are still guarded below.
        SELECT EXISTS(
          SELECT 1 FROM factory_dispatch_trip_financials
           WHERE company_id=old_company_id AND order_id=NEW.order_id
             AND status = 'CONSOLIDATED'
        ) INTO has_live;
        IF has_live THEN
          RAISE EXCEPTION 'Cannot add bales after the dispatch invoice is consolidated';
        END IF;
        SELECT EXISTS(
          SELECT 1 FROM factory_dispatch_trip_financials
           WHERE company_id=old_company_id AND order_id=NEW.order_id
             AND status = 'POSTED'
        ) INTO has_live;
        IF has_live AND (
          order_status NOT IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION')
          OR order_invoice_number IS NOT NULL
        ) THEN
          RAISE EXCEPTION 'Cannot add bales to a completed dispatch loading';
        END IF;
        RETURN NEW;
      END IF;
    
      SELECT company_id, status, invoice_number
        INTO old_company_id, order_status, order_invoice_number
        FROM customer_orders WHERE id = OLD.order_id;
      IF old_company_id IS NULL THEN RETURN OLD; END IF;
      SELECT EXISTS(
        SELECT 1 FROM factory_dispatch_trip_financials
         WHERE company_id=old_company_id AND order_id=OLD.order_id
           AND status IN ('POSTED','CONSOLIDATED')
      ) INTO has_live;
      IF NOT has_live THEN
        IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
      END IF;
      SELECT EXISTS (
        SELECT 1 FROM factory_dispatch_trip_financial_bales b
          JOIN factory_dispatch_trip_financials f
            ON f.id=b.financial_id AND f.company_id=b.company_id
           AND f.order_id=b.order_id AND f.dispatch_id=b.dispatch_id
         WHERE b.company_id=old_company_id AND b.order_id=OLD.order_id
           AND b.bale_id=OLD.bale_id AND b.snapshot_revision=f.snapshot_revision
           AND f.status IN ('POSTED','CONSOLIDATED')
      ) INTO is_posted_bale;
    
      IF TG_OP = 'UPDATE' THEN
        -- Allow a price-only correction to an unposted bale in an open order.
        -- Posted snapshots, identities, signed and consolidated orders stay locked.
        IF NOT is_posted_bale
           AND order_status IN ('DRAFT', 'LOADING', 'PENDING_VERIFICATION', 'VERIFIED')
           AND order_invoice_number IS NULL
           AND (to_jsonb(NEW) - 'price_used') = (to_jsonb(OLD) - 'price_used')
           AND NOT EXISTS (
             SELECT 1 FROM factory_dispatch_trip_financials
              WHERE company_id=old_company_id AND order_id=OLD.order_id AND status='CONSOLIDATED'
           )
           AND NOT EXISTS (
             SELECT 1 FROM factory_dispatch_order_consolidations
              WHERE company_id=old_company_id AND order_id=OLD.order_id
                AND reconciled_at IS NOT NULL AND status IN ('DRAFT','FINALIZED')
           )
        THEN RETURN NEW; END IF;
        RAISE EXCEPTION 'Loading bale records are locked while dispatch trips have live financial postings';
      END IF;
      IF is_posted_bale THEN
        RAISE EXCEPTION 'Financially posted dispatch bale cannot be removed from Pending Loading';
      END IF;
      -- Unshipped/unscanned bale removals remain possible through the authorized
      -- reconciliation endpoint, which checks status and approver on the server.
      RETURN OLD;
    END;
    $function$;
