import { kinds } from "@shared/salesTransferCharges";
import { credits, totals, applyCharges } from "./charges";
import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import type { PoolClient } from "pg";
import type { DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { postErpVoucherTx, withAuthorizedPostingCompany } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { destinationContainerGitPostingLines } from "../intercompany/container-trading-import/containerDestinationPosting";
import { DraftError } from "./draftCatalog";
import type { ResaleCommand, ResaleLink } from "./orderHistory.mjs";
import type { Pending } from "./resale";

export async function postResale(
  db: PoolClient,
  tx: DbTransaction,
  r: Pending & { review: string },
  cmd: ResaleCommand,
): Promise<ResaleLink[]> {
  const mid = cmd.route.properties;
  const previous = cmd.charges.filter((c) => c.stage === "source");
  const added = cmd.charges.filter((c) => c.stage === "properties");
  const prior = totals(r.value, previous);
  const final = totals(r.value, cmd.charges);
  const chargeLines = await credits(db, mid, added);
  const locked = await db.query(
    `SELECT p.id FROM purchase_orders p JOIN containers c ON c.id=p.container_id
 JOIN suppliers s ON s.id=p.supplier_id AND s.company_id=$2 AND s.active AND s.deleted_at IS NULL
 WHERE p.id=$1 AND p.company_id=$2 AND c.company_id=$2 AND p.po_number=$3 AND c.container_number=$3
 AND p.status='Open' AND c.status='OTW' AND c.deleted_at IS NULL AND c.offload_date IS NULL
 AND p.currency='USD' AND p.items_total=$4 AND c.items_total=$4 AND c.grand_total=$6 AND c.charges_total=$7
 AND p.voucher_id IS NULL AND c.supplier_id=p.supplier_id AND c.import_date=$5
 AND coalesce(p.freight,0)=$8 AND coalesce(p.discount,0)=0 AND coalesce(p.surcharge,0)=$9
 AND coalesce(p.fumigation,0)=$10 AND coalesce(p.document_charges,0)=$11 AND coalesce(p.other_charges,0)=0
 AND NOT EXISTS(SELECT FROM
 (SELECT charge_type,amount FROM container_charges WHERE container_id=c.id) x
 FULL JOIN (SELECT * FROM unnest($12::text[], $13::numeric[]) AS u(charge_type,amount) WHERE amount>0) y
 USING(charge_type) WHERE x.amount IS DISTINCT FROM y.amount)
 AND (SELECT count(*) FROM container_charges WHERE container_id=c.id)=$14
 AND NOT EXISTS(SELECT FROM intercompany_trades WHERE physical_container_id=c.id)

 FOR UPDATE OF p,c`,
    [
      r.po,
      mid,
      r.number,
      r.value,
      r.date,
      prior.landed,
      prior.extra,
      ...prior.amounts,
      kinds,
      prior.amounts,
      prior.amounts.filter((a) => a !== "0.00").length,
    ],
  );
  if (!locked.rowCount) throw new DraftError("The Properties PO is no longer an unchanged OTW order.");
  await applyCharges(db, r.po, mid, r.value, cmd.charges, previous);
  const checked = await db.query(
    `WITH expected AS (
 SELECT properties_item_id AS item,sum(quantity) AS qty,sum(relieved_value) AS amount FROM sales_transfer_lines
 WHERE order_id=$1 AND version=$2 GROUP BY 1), actual AS (
 SELECT stock_item_id AS item,sum(quantity) AS qty,sum(line_total) AS amount,
 bool_and(quantity>0 AND rate>=0 AND line_total>=0 AND abs(quantity*rate-line_total)<=0.005) AS valid
 FROM po_line_items WHERE po_id=$3 GROUP BY 1)
 SELECT FROM expected FULL JOIN actual USING(item) WHERE expected.qty IS DISTINCT FROM actual.qty
 OR expected.amount IS DISTINCT FROM actual.amount OR actual.valid IS NOT TRUE`,
    [r.id, r.version, r.po],
  );
  if (checked.rowCount || !cmd.lines.length) throw new DraftError("Properties lines do not match the approved order.");
  // Create an internal workbook so the normal linked-PO workflow can trace every destination row.
  const rows = await db.query<{ id: number; code: string; quantity: string; rate: string }>(
    `
 SELECT l.id,s.code,l.quantity::text,l.rate::text FROM po_line_items l JOIN stock_items s ON s.id=l.stock_item_id
 WHERE l.po_id=$1 AND s.company_id=$2 AND s.active AND s.deleted_at IS NULL ORDER BY l.id FOR SHARE OF l,s`,
    [r.po, mid],
  );
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Purchase Orders");
  sheet.addRow([
    "PO_Number",
    "Container_Number",
    "Item_Barcode",
    "Quantity",
    "Rate",
    "Currency",
    "Charge_Type",
    "Charge_Amount",
  ]);
  const rowMap = rows.rows.map((l) => ({
    id: l.id,
    row: sheet.addRow([r.number, r.number, l.code, l.quantity, l.rate, "USD"]).number,
  }));
  final.amounts.forEach((amount, i) => {
    if (amount !== "0.00") sheet.addRow([r.number, r.number, null, null, null, null, kinds[i], amount]);
  });
  const digest = createHash("sha256")
    .update(new Uint8Array(await book.xlsx.writeBuffer()))
    .digest("hex");
  const actor = { userId: cmd.actorId, reason: "Manual at-cost transfer resale" };
  const source = await postErpVoucherTx(tx, {
    companyId: mid,
    voucherDate: r.date,
    voucherType: "Purchase",
    description: [r.number, r.partnerName, r.destinationName].join(" - "),
    actor,
    source: { type: "sales-transfer-resale", id: r.id },
    lines: [
      { ledgerAccountId: r.ar!, debit: final.landed, narration: "At-cost intercompany receivable" },
      { supplierId: r.partner, credit: prior.landed, narration: "Original supplier payable" },
      ...chargeLines,
    ],
  });
  const destination = await withAuthorizedPostingCompany(r.destination, () =>
    postErpVoucherTx(tx, {
      companyId: r.destination,
      voucherDate: r.date,
      voucherType: "Purchase",
      description: r.number + " - " + r.propertiesName,
      actor,
      source: { type: "sales-transfer-transit", id: r.id },
      lines: destinationContainerGitPostingLines({
        goodsInTransitLedgerAccountId: r.git!,
        propertiesSupplierId: r.payable!,
        confirmedLandedCost: final.landed,
        sourceCompanyName: r.propertiesName,
      }),
    }),
  );
  await assertTransactionCompanyScope(tx, mid);
  if (source.replayed || destination.replayed) throw new DraftError("Unexpected duplicate resale posting.");
  const sv = source.voucher.id,
    dv = destination.voucher.id;
  await db.query("UPDATE purchase_orders SET voucher_id=$1 WHERE id=$2 AND company_id=$3", [sv, r.po, mid]);
  const {
    rows: [po],
  } = await db.query<{ id: number }>(
    `INSERT INTO purchase_orders(company_id,container_id,po_number,supplier_id,
 voucher_id,currency,items_total,status,native_items_total,native_line_count,freight,surcharge,fumigation,document_charges,native_freight,native_surcharge,native_fumigation,native_document_charges)
 SELECT $1,container_id,$2,$3,$4,'USD',items_total,'Open',items_total,native_line_count,freight,surcharge,fumigation,document_charges,freight,surcharge,fumigation,document_charges FROM purchase_orders WHERE id=$5 RETURNING id`,
    [r.destination, r.number + "-D", r.payable, dv, r.po],
  );
  const {
    rows: [trade],
  } = await db.query<{ id: number }>(
    `INSERT INTO intercompany_trades(relationship_id,physical_container_id,source_company_id,
 destination_company_id,original_supplier_po_id,destination_po_id,state) VALUES ($1,$2,$3,$4,$5,$6,'pending') RETURNING id`,
    [r.policy, r.container, mid, r.destination, r.po, po.id],
  );
  await db.query(
    "INSERT INTO intercompany_trade_source_pos(trade_id,source_po_id,original_po_number) VALUES ($1,$2,$3)",
    [trade.id, r.po, r.number],
  );
  // Allocate identifiers before inserting to preserve exact links even for identical split-rate rows.
  const links = await db.query(
    `WITH mapping AS (SELECT DISTINCT properties_item_id,destination_item_id
 FROM jsonb_to_recordset($1) AS m(properties_item_id int,destination_item_id int)),
 paired AS MATERIALIZED (SELECT l.*,x.row AS excel_row,s.name AS label,s.id AS target,nextval(pg_get_serial_sequence('po_line_items','id')) AS new_id
 FROM po_line_items l JOIN jsonb_to_recordset($6) AS x(id int,"row" int) ON x.id=l.id JOIN mapping m ON m.properties_item_id=l.stock_item_id
 JOIN stock_items s ON s.id=m.destination_item_id AND s.company_id=$2 WHERE l.po_id=$3),
 inserted AS (INSERT INTO po_line_items(id,po_id,stock_item_id,item_name,quantity,rate,line_total,native_rate,native_line_total)
 SELECT new_id,$4,target,label,quantity,rate,line_total,rate,line_total FROM paired RETURNING id)
 INSERT INTO intercompany_trade_line_links(trade_id,source_line_id,destination_line_id,original_excel_row)
 SELECT $5,p.id,i.id,p.excel_row FROM paired p JOIN inserted i ON i.id=p.new_id`,
    [JSON.stringify(cmd.lines), r.destination, r.po, po.id, trade.id, JSON.stringify(rowMap)],
  );
  if (
    !links.rowCount ||
    links.rowCount !== (await db.query("SELECT FROM po_line_items WHERE po_id=$1", [r.po])).rowCount
  )
    throw new DraftError("Incomplete destination line mapping.");
  await db.query("UPDATE intercompany_trades SET state='active' WHERE id=$1", [trade.id]);
  const {
    rows: [batch],
  } = await db.query<{ batch_id: number }>(
    `WITH batch AS (INSERT INTO intercompany_import_batches(source_company_id,file_name,file_sha256,request_fingerprint,created_by,state,confirmed_at,origin_kind)
 VALUES ($1,$2||'.xlsx',$10,$3,$4,'confirmed',now(),'excel') RETURNING id)
 INSERT INTO intercompany_import_batch_containers(batch_id,container_number,destination_company_id,physical_container_id,trade_id,
 confirmed_landed_cost,charges_confirmed,charge_evidence_reference) SELECT id,$2,$5,$6,$7,$8,true,$9 FROM batch RETURNING batch_id`,
    [
      mid,
      r.number,
      r.review,
      cmd.actorId,
      r.destination,
      r.container,
      trade.id,
      final.landed,
      "Sales transfer " + r.id,
      digest,
    ],
  );
  await db.query(
    `INSERT INTO intercompany_audit_events(event_key,relationship_id,source_company_id,actor_user_id,event_type,source_reference,payload)
 VALUES ($1,$2,$3,$4,'container-import-confirmed',$5,$6)`,
    [
      "ic-container-import:" + batch.batch_id + ":" + trade.id,
      r.policy,
      mid,
      cmd.actorId,
      digest,
      JSON.stringify({
        orderId: r.id,
        physicalContainerId: r.container,
        sourcePoIds: [r.po],
        originalSupplierVoucherIds: [sv],
        sourcePurchaseVoucherId: sv,
        technicalProfitNetting: true,
        destinationPoId: po.id,
        destinationVoucherId: dv,
        destinationStockItemIds: cmd.lines.map((l) => l.destination_item_id),
        landedCost: final.landed,
        chargesConfirmed: true,
      }),
    ],
  );
  return [
    { stage: "destination", po_id: po.id },
    { stage: "destination", trade_id: trade.id },
    { stage: "properties", voucher_id: sv },
    { stage: "destination", voucher_id: dv },
  ];
}
