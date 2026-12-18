-- Append-only history. Add the lines, charges and links before sealing each revision.
CREATE TABLE public.sales_transfer_orders (
  id uuid PRIMARY KEY,
  source_company_id integer NOT NULL REFERENCES public.companies,
  properties_company_id integer NOT NULL REFERENCES public.companies,
  destination_company_id integer NOT NULL REFERENCES public.companies,
  order_number varchar(100) NOT NULL CHECK (btrim(order_number) <> '' AND order_number = btrim(order_number)),
  entire_location_id integer REFERENCES public.locations,
  currency varchar(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  first_version integer GENERATED ALWAYS AS (1) STORED,
  CHECK (source_company_id <> properties_company_id AND source_company_id <> destination_company_id
    AND properties_company_id <> destination_company_id)
);
CREATE UNIQUE INDEX sales_transfer_number ON public.sales_transfer_orders (source_company_id, lower(order_number));
CREATE INDEX sales_transfer_inbox ON public.sales_transfer_orders (properties_company_id, destination_company_id);
CREATE INDEX sales_transfer_destination ON public.sales_transfer_orders (destination_company_id);

CREATE TABLE public.sales_transfer_revisions (
  order_id uuid NOT NULL REFERENCES public.sales_transfer_orders,
  version integer NOT NULL CHECK (version > 0),
  action text NOT NULL CHECK (action IN ('save','confirm','resell','receive','revise','reverse')),
  state text NOT NULL CHECK (state IN ('draft','properties_otw','destination_otw','received','reversed')),
  supplier_id integer NOT NULL REFERENCES public.suppliers,
  effective_date date NOT NULL,
  inventory_basis text NOT NULL CHECK (inventory_basis IN ('periodic','perpetual')),
  goods_value numeric(20,2) NOT NULL CHECK (goods_value >= 0 AND goods_value <> 'NaN'),
  request_key varchar(128) NOT NULL CHECK (btrim(request_key) <> ''),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  actor_id varchar NOT NULL REFERENCES public.users,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (order_id, version),
  UNIQUE (order_id, request_key)
);
ALTER TABLE public.sales_transfer_orders ADD CONSTRAINT sales_transfer_initial_revision
  FOREIGN KEY (id, first_version) REFERENCES public.sales_transfer_revisions DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE public.sales_transfer_lines (
  order_id uuid NOT NULL,
  version integer NOT NULL,
  location_id integer NOT NULL REFERENCES public.locations,
  stock_item_id integer NOT NULL REFERENCES public.stock_items,
  properties_item_id integer REFERENCES public.stock_items,
  destination_item_id integer REFERENCES public.stock_items,
  quantity numeric(15,3) NOT NULL CHECK (quantity > 0 AND quantity <> 'NaN'),
  average_rate numeric(20,7) NOT NULL CHECK (average_rate >= 0 AND average_rate <> 'NaN'),
  relieved_value numeric(20,2) NOT NULL CHECK (relieved_value >= 0 AND relieved_value <> 'NaN'),
  PRIMARY KEY (order_id, version, location_id, stock_item_id),
  FOREIGN KEY (order_id, version) REFERENCES public.sales_transfer_revisions DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE public.sales_transfer_charges (
  order_id uuid NOT NULL,
  version integer NOT NULL,
  charge_id uuid NOT NULL,
  stage text NOT NULL CHECK (stage IN ('source','properties','destination')),
  account_id integer NOT NULL REFERENCES public.ledger_accounts,
  amount numeric(20,2) NOT NULL CHECK (amount > 0 AND amount <> 'NaN'),
  narration text NOT NULL CHECK (btrim(narration) <> ''),
  PRIMARY KEY (order_id, version, charge_id),
  FOREIGN KEY (order_id, version) REFERENCES public.sales_transfer_revisions DEFERRABLE INITIALLY DEFERRED
);

-- Only newly created documents are attached. Earlier links survive corrections and reversals.
CREATE TABLE public.sales_transfer_links (
  order_id uuid NOT NULL,
  version integer NOT NULL,
  stage text NOT NULL CHECK (stage IN ('source','properties','destination')),
  voucher_id integer UNIQUE REFERENCES public.vouchers,
  po_id integer UNIQUE REFERENCES public.purchase_orders,
  trade_id integer UNIQUE REFERENCES public.intercompany_trades,
  receipt_id bigint UNIQUE REFERENCES public.intercompany_destination_receipts,
  movement_id bigint UNIQUE REFERENCES public.canonical_stock_movements,
  CHECK (num_nonnulls(voucher_id,po_id,trade_id,receipt_id,movement_id) = 1),
  CHECK (po_id IS NULL OR stage <> 'source'),
  CHECK ((trade_id IS NULL AND receipt_id IS NULL) OR stage = 'destination'),
  FOREIGN KEY (order_id, version) REFERENCES public.sales_transfer_revisions DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX sales_transfer_history ON public.sales_transfer_links (order_id, version);
CREATE UNIQUE INDEX sales_transfer_one_po ON public.sales_transfer_links (order_id, stage) WHERE po_id IS NOT NULL;
CREATE UNIQUE INDEX sales_transfer_one_trade ON public.sales_transfer_links (order_id) WHERE trade_id IS NOT NULL;
CREATE UNIQUE INDEX sales_transfer_one_receipt ON public.sales_transfer_links (order_id) WHERE receipt_id IS NOT NULL;

CREATE FUNCTION public.sales_transfer_protect_history() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Sales transfer history is immutable'; END IF;
  IF TG_TABLE_NAME = 'sales_transfer_orders' THEN
    IF NOT EXISTS (SELECT FROM companies WHERE id=NEW.properties_company_id AND company_type='properties')
      OR (NEW.entire_location_id IS NOT NULL AND NOT EXISTS (
        SELECT FROM locations WHERE id=NEW.entire_location_id AND company_id=NEW.source_company_id))
    THEN RAISE EXCEPTION 'Invalid sales transfer route'; END IF;
  ELSE
    PERFORM FROM sales_transfer_orders WHERE id=NEW.order_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Sales transfer order outside scope'; END IF;
    IF EXISTS (SELECT FROM sales_transfer_revisions WHERE order_id=NEW.order_id AND version>=NEW.version)
    THEN RAISE EXCEPTION 'Sales transfer revision is sealed'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.sales_transfer_seal() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  hdr sales_transfer_orders%ROWTYPE;
  prior sales_transfer_revisions%ROWTYPE;
  expected text;
  src integer;
  mid integer;
  dst integer;
  linked record;
BEGIN
  SELECT * INTO STRICT hdr FROM sales_transfer_orders WHERE id=NEW.order_id;
  src := hdr.source_company_id;
  mid := hdr.properties_company_id;
  dst := hdr.destination_company_id;
  SELECT * INTO prior FROM sales_transfer_revisions WHERE order_id=NEW.order_id ORDER BY version DESC LIMIT 1;
  IF NEW.version <> coalesce(prior.version,0)+1 THEN RAISE EXCEPTION 'Stale sales transfer version'; END IF;
  expected := CASE
    WHEN NEW.action='save' AND coalesce(prior.state,'draft')='draft' THEN 'draft'
    WHEN NEW.action='confirm' AND prior.state='draft' THEN 'properties_otw'
    WHEN NEW.action='resell' AND prior.state='properties_otw' THEN 'destination_otw'
    WHEN NEW.action='receive' AND prior.state='destination_otw' THEN 'received'
    WHEN NEW.action='revise' AND prior.state IN ('properties_otw','destination_otw','received') THEN prior.state
    WHEN NEW.action='reverse' AND prior.state IN ('properties_otw','destination_otw','received') THEN 'reversed'
  END;
  IF NEW.state IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Invalid sales transfer transition'; END IF;
  -- A delivery or receipt cannot silently reprice or redirect the original issue.
  IF NEW.action IN ('resell','receive','reverse') AND (
    NEW.supplier_id <> prior.supplier_id OR NEW.goods_value <> prior.goods_value
    OR EXISTS (
      SELECT FROM (
        SELECT location_id,stock_item_id,quantity,average_rate,relieved_value,properties_item_id,
          CASE WHEN NEW.action <> 'resell' THEN destination_item_id END AS destination_id
        FROM sales_transfer_lines WHERE order_id=NEW.order_id AND version IN (prior.version,NEW.version)
        GROUP BY 1,2,3,4,5,6,7 HAVING count(*) <> 2
      ) changed_lines
    ) OR EXISTS (
      SELECT FROM sales_transfer_charges
      WHERE order_id=NEW.order_id AND version IN (prior.version,NEW.version)
        AND stage <> CASE NEW.action WHEN 'resell' THEN 'properties' WHEN 'receive' THEN 'destination' ELSE '' END
      GROUP BY charge_id,stage,account_id,amount,narration HAVING count(*) <> 2
    )
  ) THEN RAISE EXCEPTION 'Revise existing sales transfer details explicitly'; END IF;
  IF NOT EXISTS (SELECT FROM suppliers WHERE id=NEW.supplier_id AND company_id=src)
    THEN RAISE EXCEPTION 'Supplier outside source company'; END IF;

  IF NEW.goods_value IS DISTINCT FROM (SELECT sum(relieved_value) FROM sales_transfer_lines
      WHERE order_id=NEW.order_id AND version=NEW.version)
    OR (NEW.state <> 'draft' AND NEW.goods_value <= 0)
    THEN RAISE EXCEPTION 'Sales transfer value mismatch'; END IF;
  IF EXISTS (
    SELECT FROM sales_transfer_lines l
    LEFT JOIN locations wh ON wh.id=l.location_id AND wh.company_id=src
    LEFT JOIN stock_items a ON a.id=l.stock_item_id AND a.company_id=src
    LEFT JOIN stock_items b ON b.id=l.properties_item_id AND b.company_id=mid
    LEFT JOIN stock_items c ON c.id=l.destination_item_id AND c.company_id=dst
    WHERE l.order_id=NEW.order_id AND l.version=NEW.version AND (
      wh.id IS NULL OR a.id IS NULL OR l.location_id <> hdr.entire_location_id
      OR (b.id IS NULL AND (l.properties_item_id IS NOT NULL OR NEW.state <> 'draft'))
      OR (c.id IS NULL AND (l.destination_item_id IS NOT NULL OR NEW.state IN ('destination_otw','received'))))
  ) THEN RAISE EXCEPTION 'Missing or out-of-scope item or location'; END IF;
  IF EXISTS (SELECT FROM sales_transfer_lines WHERE order_id=NEW.order_id AND version=NEW.version
    GROUP BY stock_item_id HAVING count(DISTINCT properties_item_id)>1 OR count(DISTINCT destination_item_id)>1)
    THEN RAISE EXCEPTION 'Conflicting item mapping'; END IF;
  IF EXISTS (
    SELECT FROM sales_transfer_charges c LEFT JOIN ledger_accounts a ON a.id=c.account_id
    WHERE c.order_id=NEW.order_id AND c.version=NEW.version AND (
      a.company_id IS DISTINCT FROM CASE c.stage WHEN 'source' THEN src WHEN 'properties' THEN mid ELSE dst END
      OR (c.stage='properties' AND NEW.state IN ('draft','properties_otw'))
      OR (c.stage='destination' AND NEW.state IN ('draft','properties_otw','destination_otw')))
  ) THEN RAISE EXCEPTION 'Invalid charge stage or account'; END IF;

  IF EXISTS (
    SELECT FROM sales_transfer_links l
    LEFT JOIN vouchers v ON v.id=l.voucher_id
    LEFT JOIN purchase_orders p ON p.id=l.po_id
    LEFT JOIN canonical_stock_movements m ON m.id=l.movement_id
    LEFT JOIN intercompany_trades t ON t.id=l.trade_id
    LEFT JOIN intercompany_destination_receipts r ON r.id=l.receipt_id
    WHERE l.order_id=NEW.order_id AND l.version=NEW.version AND (
      coalesce(v.company_id,p.company_id,m.company_id,t.destination_company_id,r.destination_company_id)
        IS DISTINCT FROM CASE l.stage WHEN 'source' THEN src WHEN 'properties' THEN mid ELSE dst END
      OR (l.po_id IS NOT NULL AND NOT ((NEW.action='confirm' AND l.stage='properties')
        OR (NEW.action='resell' AND l.stage='destination')))
      OR (l.trade_id IS NOT NULL AND (NEW.action<>'resell' OR t.state<>'active' OR t.source_company_id<>mid OR NOT EXISTS (
        SELECT FROM sales_transfer_links a JOIN sales_transfer_links b ON a.order_id=b.order_id
        WHERE a.order_id=NEW.order_id AND a.version<NEW.version AND b.version=NEW.version
          AND a.stage='properties' AND a.po_id=t.original_supplier_po_id
          AND b.stage='destination' AND b.po_id=t.destination_po_id)))
      OR (l.receipt_id IS NOT NULL AND (NEW.action<>'receive' OR NOT EXISTS (
        SELECT FROM sales_transfer_links a WHERE a.order_id=NEW.order_id AND a.version<NEW.version AND a.trade_id=r.trade_id)))
      OR (l.stage='destination' AND NEW.state='properties_otw'))
  ) THEN RAISE EXCEPTION 'Invalid sales transfer document link'; END IF;
  SELECT count(*) AS n, count(voucher_id) FILTER (WHERE stage='source') AS source_vouchers,
    count(po_id) AS pos, count(trade_id) AS trades, count(receipt_id) AS receipts INTO linked
    FROM sales_transfer_links WHERE order_id=NEW.order_id AND version=NEW.version;
  IF (NEW.action='save' AND linked.n<>0)
    OR (NEW.action='confirm' AND (linked.source_vouchers<>1 OR linked.pos<>1))
    OR (NEW.action='resell' AND (linked.pos<>1 OR linked.trades<>1))
    OR (NEW.action='receive' AND linked.receipts<>1)
    OR (NEW.action='reverse' AND linked.n=0)
    THEN RAISE EXCEPTION 'Missing or premature sales transfer documents'; END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['sales_transfer_orders','sales_transfer_revisions','sales_transfer_lines',
    'sales_transfer_charges','sales_transfer_links'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('CREATE TRIGGER guard_history BEFORE INSERT OR UPDATE OR DELETE ON public.%I
      FOR EACH ROW EXECUTE FUNCTION public.sales_transfer_protect_history()',tbl);
    EXECUTE format('CREATE POLICY sales_transfer_scope ON public.%I USING (%s)',tbl,
      CASE WHEN tbl='sales_transfer_orders' THEN 'public.erp_company_scope_matches(source_company_id)'
      ELSE 'EXISTS (SELECT FROM public.sales_transfer_orders o WHERE o.id=order_id)' END);
  END LOOP;
END $$;
CREATE TRIGGER seal_revision BEFORE INSERT ON public.sales_transfer_revisions
  FOR EACH ROW EXECUTE FUNCTION public.sales_transfer_seal();
