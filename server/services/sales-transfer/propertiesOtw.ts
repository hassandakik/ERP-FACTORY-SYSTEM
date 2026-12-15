import type { PoolClient } from "pg";
import { DraftError, type DraftScope } from "./draftCatalog";
import type { ConfirmationCommand } from "./orderHistory.mjs";

// Never accept a company or an item mapping from the confirmation form.
export async function prepareProperties(
  client: PoolClient,
  scope: DraftScope,
  orderId: string,
  version: number,
  supplier: number,
) {
  const {
    rows: [route],
  } = await client.query<{ company: number }>(
    `
 SELECT o.properties_company_id AS company FROM sales_transfer_orders o
 JOIN user_company_roles r ON r.company_id=o.properties_company_id AND r.user_id=$3
 WHERE o.id=$1 AND o.source_company_id=$2 AND r.role IN ('Owner','Admin') AND r.assigned_location_id IS NULL
 FOR SHARE OF r`,
    [orderId, scope.source, scope.userId],
  );
  if (!route || !scope.companies.includes(route.company))
    throw new DraftError("Properties owner or admin access is required.");
  const company = route.company;
  // Limit secondary access to the verified company for the life of this transaction.
  await client.query("SELECT set_config('app.authorized_company_ids',$1,true)", [String(company)]);
  const partner = await client.query(
    `SELECT s.id FROM suppliers s JOIN companies c ON c.id=s.company_id
 WHERE s.company_id=$1 AND s.id=$2 AND s.active AND s.deleted_at IS NULL
 AND c.active AND c.company_type='properties' AND c.base_currency='USD' FOR SHARE OF s,c`,
    [company, supplier],
  );
  if (partner.rowCount !== 1) throw new DraftError("Choose an active supplier in the USD Properties company.");
  const { rows } = await client.query<{ id: number; code: string; matches: number[] }>(
    `
 WITH source_items AS (
 SELECT DISTINCT s.id,s.code,s.uom FROM sales_transfer_lines l JOIN stock_items s ON s.id=l.stock_item_id
 WHERE l.order_id=$1 AND l.version=$2 AND s.company_id=$3
 ), codes AS (
 SELECT id,upper(trim(code)) AS code FROM stock_items WHERE company_id=$4
 UNION ALL SELECT stock_item_id,upper(trim(alias_code)) FROM stock_item_code_aliases WHERE company_id=$4
 )
 SELECT a.id,a.code,array_agg(DISTINCT b.id) FILTER (WHERE b.id IS NOT NULL) AS matches
 FROM source_items a LEFT JOIN codes k ON k.code=upper(trim(a.code))
 LEFT JOIN stock_items b ON b.id=k.id AND b.company_id=$4 AND b.active AND b.deleted_at IS NULL
 AND lower(trim(b.uom))=lower(trim(a.uom))
 GROUP BY a.id,a.code`,
    [orderId, version, scope.source, company],
  );
  const items = new Map<number, number>();
  for (const row of rows) {
    if (row.matches?.length !== 1)
      throw new DraftError(
        "Check Properties code or alias and unit for " + row.code + ". Exactly one active match is required.",
      );
    items.set(row.id, row.matches[0]);
  }
  return {
    items,
    createOtw: async (_tx: unknown, cmd: ConfirmationCommand) => {
      const params = [company, supplier, cmd.route.number, cmd.goodsValue, cmd.effectiveDate];
      const {
        rows: [po],
      } = await client.query<{ id: number }>(
        `
 WITH shipment AS (
 INSERT INTO containers(company_id,supplier_id,container_number,items_total,charges_total,grand_total,import_date,status)
 VALUES ($1,$2,$3,$4,0,$4,$5,'OTW') RETURNING id)
 INSERT INTO purchase_orders(company_id,supplier_id,container_id,po_number,currency,items_total,status,native_items_total)
 SELECT $1,$2,id,$3,'USD',$4,'Open',$4 FROM shipment RETURNING id`,
        params,
      );
      // PO rates have two decimals. Distribute residual cents at the next rate,
      // then round the two complementary amounts to the exact relieved total.
      await client.query(
        `
 WITH lines AS (
 SELECT properties_item_id AS item,quantity AS qty,relieved_value AS amount,
 div(relieved_value*100,quantity)/100 AS low
 FROM jsonb_to_recordset($1) AS l(properties_item_id int,quantity numeric,relieved_value numeric)
 ), parts AS (
 SELECT *, (amount-low*qty)*100 AS high_qty FROM lines
 ), priced AS (
 SELECT *,round(high_qty*(low+0.01),2) AS high_amount FROM parts
 )
 INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total,native_rate,native_line_total)
 SELECT $2,p.item,s.name,x.q,x.r,x.total,x.r,x.total FROM priced p
 JOIN stock_items s ON s.id=p.item AND s.company_id=$3
 CROSS JOIN LATERAL (VALUES (qty-high_qty,low,amount-high_amount),(high_qty,low+0.01,high_amount)) x(q,r,total)
 WHERE x.q>0`,
        [JSON.stringify(cmd.lines), po.id, company],
      );
      await client.query(
        "UPDATE purchase_orders SET native_line_count=(SELECT count(*) FROM po_line_items WHERE po_id=$1) WHERE id=$1 AND company_id=$2",
        [po.id, company],
      );
      return po.id;
    },
  };
}
