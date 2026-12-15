import { kinds, chargeTotals, cost, type Charge } from "@shared/salesTransferCharges";
import ExcelJS from "exceljs";
import Decimal from "decimal.js";
import type { PoolClient } from "pg";
import { DraftError } from "./draftCatalog";
import type { Access } from "./resale";

type FileRow = {
  orderId: string;
  poNumber: string;
  container: string;
  destination: string;
  value: string;
  date: string;
};
type Item = { code: string; quantity: string; rate: string; amount: string; item: number };
type Document = FileRow & {
  items: Item[];
  goods: string;
  charges: Charge[];
  amounts: string[];
  supplier: string;
  approved: { item: number; quantity: string; amount: string }[];
  count: number;
};

const linked = `
 FROM sales_transfer_orders o
 JOIN sales_transfer_links l ON l.order_id=o.id AND l.stage='destination' AND l.trade_id IS NOT NULL
 JOIN sales_transfer_revisions r ON r.order_id=o.id AND r.version=l.version AND r.action='resell'
 JOIN intercompany_trades t ON t.id=l.trade_id AND t.state='active' AND t.source_company_id=o.properties_company_id
   AND t.destination_company_id=o.destination_company_id
 JOIN sales_transfer_links dest ON dest.order_id=o.id AND dest.version=r.version AND dest.po_id=t.destination_po_id
   AND dest.stage='destination'
 JOIN purchase_orders p ON p.id=t.destination_po_id AND p.company_id=t.destination_company_id
 JOIN containers c ON c.id=t.physical_container_id AND c.id=p.container_id AND c.company_id=$1 AND c.deleted_at IS NULL
 JOIN companies d ON d.id=t.destination_company_id
 JOIN suppliers s ON s.id=p.supplier_id AND s.company_id=d.id
 WHERE o.properties_company_id=$1 AND o.source_company_id=ANY($2::int[]) AND d.id=ANY($2::int[])
 AND NOT EXISTS (SELECT FROM sales_transfer_revisions later WHERE later.order_id=o.id AND later.version>r.version
 AND later.action IN ('reverse','revise'))`;
const fields = `o.id AS "orderId",p.po_number AS "poNumber",c.container_number AS container,d.name AS destination,
 (r.goods_value+coalesce((SELECT sum(amount) FROM sales_transfer_charges WHERE order_id=o.id AND version=r.version),0))::text AS value,r.effective_date::text AS date`;

export async function deliveryList(db: PoolClient, a: Access) {
  return (
    await db.query<FileRow>("SELECT " + fields + linked + " ORDER BY r.recorded_at DESC,o.id", [
      a.companyId,
      a.companies,
    ])
  ).rows;
}

// Use the already posted destination lines, including split-cent rates. No second import or posting.
export async function deliveryData(db: PoolClient, a: Access, id: string) {
  const {
    rows: [doc],
  } = await db.query<Document>(
    `SELECT ${fields},s.code AS supplier,r.goods_value::text AS goods,
 ARRAY[p.freight::text,p.surcharge::text,p.fumigation::text,p.document_charges::text] AS amounts,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('narration',narration,'amount',amount::text)),'[]') FROM sales_transfer_charges WHERE order_id=o.id AND version=r.version) AS charges,
 (SELECT count(*)::int FROM po_line_items WHERE po_id=p.id) AS count,
 (SELECT jsonb_agg(jsonb_build_object('item',destination_item_id,'quantity',quantity::text,'amount',relieved_value::text))
 FROM sales_transfer_lines WHERE order_id=o.id AND version=r.version) AS approved,
 (SELECT jsonb_agg(jsonb_build_object('item',i.id,'code',i.code,'quantity',dl.quantity::text,'rate',dl.rate::text,
 'amount',dl.line_total::text) ORDER BY x.original_excel_row,x.id)
 FROM intercompany_trade_line_links x
 JOIN po_line_items dl ON dl.id=x.destination_line_id AND dl.po_id=p.id
 JOIN po_line_items sl ON sl.id=x.source_line_id AND sl.po_id=t.original_supplier_po_id
 JOIN stock_items i ON i.id=dl.stock_item_id AND i.company_id=d.id
 WHERE x.trade_id=t.id AND (dl.quantity,dl.rate,dl.line_total)=(sl.quantity,sl.rate,sl.line_total)) AS items
 ${linked} AND o.id=$3 AND p.items_total=r.goods_value AND p.currency='USD'
 AND p.po_number=o.order_number||'-D' AND c.container_number=o.order_number
 AND coalesce(p.discount,0)=0 AND coalesce(p.other_charges,0)=0
 AND c.items_total=p.items_total AND c.grand_total=p.items_total+c.charges_total
 AND c.charges_total=coalesce((SELECT sum(amount) FROM sales_transfer_charges WHERE order_id=o.id AND version=r.version),0)`,
    [a.companyId, a.companies, id],
  );
  if (!doc?.items?.length || doc.items.length !== doc.count || !doc.approved?.length)
    throw new DraftError("No current linked PO is available for this transfer.");
  return doc;
}

const Exact = Decimal.clone({ precision: 42 });
function numeric(value: string) {
  const n = Number(value);
  // Keep decimals exceeding Excel's precision as text. The PO reader accepts either form.
  return Number.isFinite(n) && new Exact(value).sd() <= 15 && new Exact(value).eq(n) ? n : value;
}

export async function deliveryWorkbook(doc: Document) {
  const remaining = new Map<number, { qty: Decimal; amount: Decimal }>();
  for (const row of doc.approved) {
    const prev = remaining.get(row.item);
    remaining.set(row.item, {
      qty: new Exact(row.quantity).plus(prev?.qty ?? 0),
      amount: new Exact(row.amount).plus(prev?.amount ?? 0),
    });
  }
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Purchase Orders", { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = [
    "PO_Number",
    "Container_Number",
    "Supplier_Code",
    "Item_Barcode",
    "Quantity",
    "Rate",
    "Currency",
    "Charge_Type",
    "Charge_Amount",
  ].map((header, i) => ({ header, width: [25, 24, 23, 28, 16, 16, 13, 24, 19][i] }));
  const header = sheet.getRow(1);
  header.height = 23;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF16465C" } };
  });
  sheet.getColumn(5).numFmt = "0.000";
  sheet.getColumn(6).numFmt = "0.00";
  let total = new Exact(0);
  for (const line of doc.items) {
    const expected = remaining.get(line.item);
    const qty = new Exact(line.quantity),
      rate = new Exact(line.rate),
      amount = new Exact(line.amount);
    if (
      !expected ||
      !line.code.trim() ||
      !qty.gt(0) ||
      !rate.gte(0) ||
      !amount.gte(0) ||
      qty.mul(rate).minus(amount).abs().gt("0.005")
    )
      throw new DraftError("Invalid destination PO line.");
    expected.qty = expected.qty.minus(qty);
    expected.amount = expected.amount.minus(amount);
    total = total.plus(qty.mul(rate));
    sheet.addRow([
      doc.poNumber,
      doc.container,
      doc.supplier,
      line.code,
      numeric(line.quantity),
      numeric(line.rate),
      "USD",
    ]);
  }
  if (!total.eq(doc.goods) || [...remaining.values()].some((x) => !x.qty.isZero() || !x.amount.isZero()))
    throw new DraftError("The destination PO no longer reconciles to the approved quantities and cost.");
  const amounts = chargeTotals(doc.charges);
  if (
    cost(
      doc.goods,
      amounts.map((amount) => ({ amount })),
    ) !== doc.value ||
    amounts.some((amount, i) => !new Exact(doc.amounts[i] ?? 0).eq(amount))
  )
    throw new DraftError("The PO charges no longer match this transfer.");
  sheet.getColumn(9).numFmt = "0.00";
  amounts.forEach((amount, i) => {
    if (amount !== "0.00")
      sheet.addRow([doc.poNumber, doc.container, null, null, null, null, null, kinds[i], numeric(amount)]);
  });
  return {
    filename: doc.poNumber.replace(/[^a-zA-Z0-9_-]/g, "_") + ".xlsx",
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
