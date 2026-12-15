import type { Charge, InputCharge } from "@shared/salesTransferCharges";
import { normalize } from "./charges";
import { deliveryList, deliveryData, deliveryWorkbook } from "./delivery";
import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { DraftError, payees } from "./draftCatalog";
import { appendSalesTransferTx, type ResaleCommand } from "./orderHistory.mjs";
import { postResale } from "./postResale";

export type Access = { companyId: number; userId: string; companies: number[]; canExport?: boolean };
export type Approval = {
  charges?: InputCharge[];
  orderId: string;
  version: number;
  requestKey: string;
  review: string;
  companyId: number;
};
export type Pending = {
  id: string;
  number: string;
  source: number;
  destination: number;
  entire: number | null;
  version: number;
  value: string;
  sourceCharges: string;
  date: string;
  supplier: number;
  po: number;
  container: number;
  partner: number;
  destinationName: string;
  sourceName: string;
  partnerName: string;
  propertiesName: string;
  policy: number | null;
  policyVersion: number | null;
  payable: number | null;
  ar: number | null;
  git: number | null;
  destinationSupplier: string | null;
};

async function pending(db: PoolClient, a: Access, id?: string) {
  const { rows } = await db.query<Pending>(
    `
 SELECT o.id,o.order_number AS number,o.source_company_id AS source,o.destination_company_id AS destination,
 o.entire_location_id AS entire,r.version,r.goods_value::text AS value,coalesce((SELECT sum(amount) FROM sales_transfer_charges WHERE order_id=o.id AND version=r.version),0)::text AS "sourceCharges",r.effective_date::text AS date,
 r.supplier_id AS supplier,p.id AS po,p.container_id AS container,p.supplier_id AS partner,
 d.name AS "destinationName",s.name AS "sourceName",b.name AS "propertiesName",e.legal_name AS "partnerName",
 k.id AS policy,k.version AS "policyVersion",k.destination_supplier_id AS payable,k.source_receivable_account_id AS ar,
 k.destination_git_account_id AS git,t.legal_name AS "destinationSupplier"
 FROM sales_transfer_orders o
 JOIN LATERAL (SELECT * FROM sales_transfer_revisions WHERE order_id=o.id ORDER BY version DESC LIMIT 1) r ON true
 JOIN sales_transfer_links l ON l.order_id=o.id AND l.stage='properties' AND l.po_id IS NOT NULL
 JOIN purchase_orders p ON p.id=l.po_id AND p.company_id=$1
 JOIN companies b ON b.id=$1 AND b.active AND b.company_type='properties' AND b.base_currency='USD'
 JOIN companies s ON s.id=o.source_company_id
 JOIN companies d ON d.id=o.destination_company_id AND d.active AND d.company_type='erp' AND d.base_currency='USD'
 JOIN suppliers e ON e.id=p.supplier_id AND e.company_id=$1
 LEFT JOIN intercompany_relationship_policies k ON k.source_company_id=$1 AND k.destination_company_id=d.id
 AND k.relationship_type='container_trade' AND k.trade_enabled AND k.base_currency='USD'
 LEFT JOIN suppliers t ON t.id=k.destination_supplier_id AND t.company_id=d.id AND t.active AND t.deleted_at IS NULL
 WHERE o.properties_company_id=$1 AND r.state='properties_otw' AND o.currency='USD'
 AND s.id=ANY($2::int[]) AND d.id=ANY($2::int[]) AND ($3::uuid IS NULL OR o.id=$3)
 ORDER BY r.recorded_at,o.id`,
    [a.companyId, a.companies, id ?? null],
  );
  return rows.map((r) => ({ ...r, review: createHash("sha256").update(JSON.stringify(r)).digest("hex") }));
}

export async function resale(db: PoolClient, a: Access, input?: Approval) {
  return drizzle(db, { schema }).transaction(
    async (tx) => {
      await authorize(db, tx, a);
      if (input && input.companyId !== a.companyId) throw new DraftError("Active company changed.");
      if (!input)
        return {
          companyId: a.companyId,
          orders: await pending(db, a),
          payees: await payees(db, a.companyId),
          canExport: !!a.canExport,
          files: a.canExport ? await deliveryList(db, a) : [],
        };
      const extra = normalize(input.charges, "properties");
      const reason =
        "At-cost resale " +
        input.review +
        (extra.length ? " " + createHash("sha256").update(JSON.stringify(extra)).digest("hex") : "");
      const receipt = async () =>
        (
          await db.query<{ poNumber: string; tradeId: number }>(
            `
 SELECT p.po_number AS "poNumber",t.id AS "tradeId" FROM sales_transfer_orders o
 JOIN sales_transfer_revisions r ON r.order_id=o.id
 JOIN sales_transfer_links l ON l.order_id=o.id AND l.version=r.version AND l.trade_id IS NOT NULL
 JOIN intercompany_trades t ON t.id=l.trade_id JOIN purchase_orders p ON p.id=t.destination_po_id
 WHERE o.id=$1 AND o.properties_company_id=$2 AND r.request_key=$3 AND r.version=$4 AND r.action='resell'
 AND r.actor_id=$5 AND r.reason=$6 AND o.source_company_id=ANY($7::int[]) AND o.destination_company_id=ANY($7::int[])`,
            [input.orderId, a.companyId, input.requestKey, input.version + 1, a.userId, reason, a.companies],
          )
        ).rows[0];
      const prior = await receipt();
      if (prior) return prior;
      const [r] = await pending(db, a, input.orderId);
      if (!r || r.review !== input.review || r.version !== input.version)
        throw new DraftError("Order or trading setup changed. Refresh the queue.");
      if (!r.policy || !r.ar || !r.git || !r.payable || !r.destinationSupplier)
        throw new DraftError("Complete the destination trading setup first.");
      const { rows } = await db.query<ResaleCommand["lines"][number] & { code: string }>(
        `
 WITH codes AS (
 SELECT id, upper(trim(code)) AS code FROM stock_items WHERE company_id=$3
 UNION ALL SELECT stock_item_id,upper(trim(alias_code)) FROM stock_item_code_aliases WHERE company_id=$3
 ), matches AS (
 SELECT c.code,lower(trim(d.uom)) AS unit,CASE WHEN count(DISTINCT c.id)=1 THEN min(c.id) END AS target
 FROM codes c JOIN stock_items d ON d.id=c.id AND d.company_id=$3 AND d.active AND d.deleted_at IS NULL
 GROUP BY c.code,lower(trim(d.uom))
 )
 SELECT l.location_id,l.stock_item_id,l.properties_item_id,l.quantity::text,l.average_rate::text,l.relieved_value::text,
 s.code,m.target AS destination_item_id
 FROM sales_transfer_lines l JOIN stock_items s ON s.id=l.properties_item_id AND s.company_id=$4
 LEFT JOIN matches m ON m.code=upper(trim(s.code)) AND m.unit=lower(trim(s.uom))
 WHERE l.order_id=$1 AND l.version=$2 ORDER BY l.location_id,l.stock_item_id`,
        [r.id, r.version, r.destination, a.companyId],
      );
      const lines = rows.map(({ code, ...line }) => {
        if (!line.destination_item_id)
          throw new DraftError(
            "Check destination code, alias and unit for " + code + ". Exactly one match is required.",
          );
        return line;
      });
      const previous = (
        await db.query<Charge>(
          "SELECT charge_id,account_id,stage,narration,amount::text FROM sales_transfer_charges WHERE order_id=$1 AND version=$2 ORDER BY charge_id",
          [r.id, r.version],
        )
      ).rows;
      if (previous.some((c) => c.stage !== "source" || extra.some((n) => n.charge_id === c.charge_id)))
        throw new DraftError("Conflicting charge history.");
      const cmd: ResaleCommand = {
        orderId: r.id,
        expectedVersion: r.version,
        requestKey: input.requestKey,
        action: "resell",
        actorId: a.userId,
        supplierId: r.supplier,
        goodsValue: r.value,
        effectiveDate: r.date,
        basis: "periodic",
        charges: [...previous, ...extra],
        reason,
        lines,
        route: {
          number: r.number,
          source: r.source,
          properties: a.companyId,
          destination: r.destination,
          entireLocationId: r.entire,
          currency: "USD",
        },
      };
      await appendSalesTransferTx(db, cmd, {
        authorize: () => a.companyId === cmd.route.properties,
        post: () => postResale(db, tx, r, cmd),
      });
      const result = await receipt();
      if (!result) throw new DraftError("Missing linked destination order.");
      return result;
    },
    { isolationLevel: "serializable" },
  );
}

async function authorize(db: PoolClient, tx: import("../../db").DbTransaction, a: Access) {
  await assertTransactionCompanyScope(tx, a.companyId);
  const role = await db.query(
    `SELECT 1 FROM user_company_roles r JOIN users u ON u.id=r.user_id
 WHERE r.company_id=$1 AND r.user_id=$2 AND u.active AND r.assigned_location_id IS NULL
 AND r.role IN ('Owner','Admin') FOR SHARE OF r,u`,
    [a.companyId, a.userId],
  );
  if (!role.rowCount || !a.companies.includes(a.companyId))
    throw new DraftError("Properties owner or admin access required.");
  await db.query("SELECT set_config('app.authorized_company_ids',$1,true)", [a.companies.join(",")]);
}

export async function downloadResale(db: PoolClient, a: Access, orderId: string) {
  if (!a.canExport) throw new DraftError("Excel export permission required.");
  const data = await drizzle(db, { schema }).transaction(
    async (tx) => {
      await authorize(db, tx, a);
      return deliveryData(db, a, orderId);
    },
    { isolationLevel: "repeatable read" },
  );
  return deliveryWorkbook(data);
}
