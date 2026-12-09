-- Native PostgreSQL fixture. Use only an empty disposable database.
-- From the repository root: psql -X -v ON_ERROR_STOP=1 -d "$DISPOSABLE_PG_URL" -f this-file
-- This intentionally uses public fixture tables and rolls everything back.
BEGIN;

CREATE TABLE intercompany_trades(id int, source_company_id int, destination_company_id int, original_supplier_po_id int, destination_po_id int, physical_container_id int, state text, version int);
CREATE TABLE intercompany_trade_source_pos(trade_id int, source_po_id int);
CREATE TABLE intercompany_import_batches(id int, origin_kind text);
CREATE TABLE intercompany_import_batch_containers(trade_id int, batch_id int);
CREATE TABLE intercompany_trade_line_links(id bigint, trade_id int, source_line_id int, destination_line_id int, original_excel_row int);
CREATE TABLE containers(id int,status text,offload_date date);
CREATE TABLE purchase_orders(id int, company_id int,status text);
CREATE TABLE po_line_items(id int, po_id int, stock_item_id int,item_name text,quantity numeric,rate numeric,line_total numeric);
CREATE TABLE intercompany_destination_receipts(trade_id int);
CREATE TABLE stock_items(id int, company_id int, code text,name text,uom text,active boolean,deleted_at timestamp);
CREATE TABLE intercompany_trade_revisions(id bigint, trade_id int, kind text, state text, revision_number int,evidence jsonb);
CREATE TABLE intercompany_audit_events(event_key text,source_company_id int,event_type text,payload jsonb);
CREATE FUNCTION ic_edit_scope_matches(target_trade_id int) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS (SELECT 1 FROM intercompany_trade_revisions r JOIN intercompany_trades t ON t.id=r.trade_id WHERE r.id=NULLIF(current_setting('erp.ic_edit_revision',true),'')::bigint AND r.trade_id=target_trade_id AND r.state='posting' AND r.revision_number=t.version+1); $$;
INSERT INTO intercompany_trades VALUES(1,1,2,10,20,9,'active',1);
INSERT INTO intercompany_trade_source_pos VALUES(1,10);
INSERT INTO intercompany_import_batches VALUES(1,'excel');
INSERT INTO intercompany_import_batch_containers VALUES(1,1);
INSERT INTO intercompany_trade_line_links VALUES(3,1,4,5,12);
INSERT INTO containers VALUES(9,'OTW',NULL);
INSERT INTO purchase_orders VALUES(10,1,'Open'),(20,2,'Open');
INSERT INTO po_line_items VALUES(4,10,11,'OLD',1,100,100),(5,20,21,'OLD',1,100,100);
INSERT INTO stock_items VALUES(11,1,'A','OLD','BALE',true,NULL),(21,2,'A','OLD','BALE',true,NULL),(12,1,'B','NEW','BALE',true,NULL),(22,2,'B','NEW','BALE',true,NULL);
INSERT INTO intercompany_trade_revisions VALUES(2,1,'line_edit','posting',2,'{"productReplacements":[{"lineLinkId":3,"sourceId":4,"destId":5,"sourceBeforeId":11,"destBeforeId":21,"sourceAfterId":12,"destAfterId":22,"sourceBeforeName":"OLD","destBeforeName":"OLD","newName":"NEW"}]}');
\ir ../../../migrations/0053_linked_excel_po_product_replacement.sql

CREATE TRIGGER ic_po_line_lock BEFORE INSERT OR UPDATE OR DELETE ON po_line_items FOR EACH ROW EXECUTE FUNCTION intercompany_block_legacy_po_change();
DO $$ BEGIN
  BEGIN UPDATE po_line_items SET stock_item_id=12,item_name='NEW' WHERE id=4; RAISE EXCEPTION 'TEST_UNEXPECTED_DIRECT'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST_UNEXPECTED_DIRECT' THEN RAISE; END IF; END;
  PERFORM set_config('erp.ic_edit_revision','2',true);
  BEGIN UPDATE po_line_items SET stock_item_id=22,item_name='NEW' WHERE id=4; RAISE EXCEPTION 'TEST_UNEXPECTED_WRONG_SIDE'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST_UNEXPECTED_WRONG_SIDE' THEN RAISE; END IF; END;
  BEGIN UPDATE po_line_items SET stock_item_id=12,item_name='NEW' WHERE id=4;
    SET CONSTRAINTS linked_import_product_pair_commit IMMEDIATE;
    RAISE EXCEPTION 'TEST_UNEXPECTED_HALF'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST_UNEXPECTED_HALF' THEN RAISE; END IF; END;
  BEGIN
    INSERT INTO intercompany_destination_receipts VALUES(1);
    UPDATE po_line_items SET stock_item_id=12,item_name='NEW' WHERE id=4;
    RAISE EXCEPTION 'TEST_UNEXPECTED_RECEIVED'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST_UNEXPECTED_RECEIVED' THEN RAISE; END IF; END;
  BEGIN
    UPDATE intercompany_import_batches SET origin_kind='historical-po';
    UPDATE po_line_items SET stock_item_id=12,item_name='NEW' WHERE id=4;
    RAISE EXCEPTION 'TEST_UNEXPECTED_HISTORICAL'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='TEST_UNEXPECTED_HISTORICAL' THEN RAISE; END IF; END;
  UPDATE po_line_items SET stock_item_id=12,item_name='NEW' WHERE id=4;
  UPDATE po_line_items SET stock_item_id=22,item_name='NEW' WHERE id=5;
  UPDATE intercompany_trades SET version=2 WHERE id=1;
  UPDATE intercompany_trade_revisions SET state='completed' WHERE id=2;
  INSERT INTO intercompany_audit_events SELECT 'ic-trade-revision:2',1,'linked-intercompany-cost-revision',evidence FROM intercompany_trade_revisions WHERE id=2;
  PERFORM set_config('erp.ic_edit_revision','',true);
  SET CONSTRAINTS linked_import_product_pair_commit IMMEDIATE;
END $$;
SELECT count(*) AS verified_pair_items FROM po_line_items WHERE (id,stock_item_id,item_name) IN ((4,12,'NEW'),(5,22,'NEW'));


ROLLBACK;
