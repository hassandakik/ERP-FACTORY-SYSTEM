import type { InputCharge } from "@shared/salesTransferCharges";
import { normalize, applyCharges } from "./charges";
import { prepareProperties } from "./propertiesOtw";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import * as schema from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { appendSalesTransferTx, type ConfirmationCommand, type DraftCommand } from "./orderHistory.mjs";
import { DraftError, type DraftScope } from "./draftCatalog";
import { postSourceTx } from "./sourcePosting";

export type Confirmation = {
  orderId: string;
  expectedVersion: number;
  requestKey: string;
  reason: string;
  charges?: InputCharge[];
};

// These mappings and the writer are provided by the Properties service, never by a browser.
export type PropertiesHandoff = {
  items: ReadonlyMap<number, number>;
  createOtw: (tx: DbTransaction, order: Readonly<ConfirmationCommand>) => Promise<number>;
};

async function authorizedApprover(client: PoolClient, scope: DraftScope) {
  const { rows } = await client.query<{ role: string; assigned_location_id: number | null }>(
    `
    SELECT r.role,r.assigned_location_id FROM user_company_roles r JOIN users u ON u.id=r.user_id
    WHERE r.company_id=$1 AND r.user_id=$2 AND u.active FOR SHARE OF r,u`,
    [scope.source, scope.userId],
  );
  const role = rows[0]?.role;
  if (
    !scope.privileged ||
    !scope.costs ||
    rows.length !== 1 ||
    rows[0].assigned_location_id !== scope.locationId ||
    !(hasRolePermission(role, "company.owner") || hasRolePermission(role, "company.admin"))
  )
    throw new DraftError("Only an authorized source owner or admin can confirm a sales transfer.");
}

async function approvedSnapshot(
  client: PoolClient,
  scope: DraftScope,
  input: Confirmation,
  items: PropertiesHandoff["items"],
) {
  const {
    rows: [header],
  } = await client.query<{
    properties: number;
    destination: number;
    currency: string;
    number: string;
    entire: number | null;
    supplier: number;
    effective: string;
    basis: DraftCommand["basis"];
    total: string;
    charged: boolean;
  }>(
    `SELECT o.properties_company_id AS properties, o.destination_company_id AS destination,
    o.currency, o.order_number AS number, o.entire_location_id AS entire, r.supplier_id AS supplier,
    r.effective_date::text AS effective, r.inventory_basis AS basis, r.goods_value::text AS total,
    EXISTS(SELECT FROM sales_transfer_charges c WHERE c.order_id=o.id AND c.version=r.version) AS charged
    FROM sales_transfer_orders o JOIN sales_transfer_revisions r ON r.order_id=o.id
    JOIN companies p ON p.id=o.properties_company_id AND p.active AND p.company_type='properties'
    JOIN companies d ON d.id=o.destination_company_id AND d.active AND d.company_type='erp'
    WHERE o.source_company_id=$1 AND o.id=$2 AND r.version=$3 AND r.state='draft'
    AND r.effective_date<=CURRENT_DATE`,
    [scope.source, input.orderId, input.expectedVersion],
  );
  if (
    !header ||
    header.charged ||
    ![scope.source, header.properties, header.destination].every((id) => scope.companies.includes(id))
  )
    throw new DraftError("An accessible, dated merchandise draft is required.");
  const { rows } = await client.query<DraftCommand["lines"][number]>(
    `
    SELECT location_id, stock_item_id, quantity::text,average_rate::text,relieved_value::text
    FROM sales_transfer_lines WHERE order_id=$1 AND version=$2 ORDER BY location_id,stock_item_id`,
    [input.orderId, input.expectedVersion],
  );
  const lines = rows.map((row) => {
    const mapped = items.get(row.stock_item_id);
    if (!mapped) throw new DraftError("A Properties item mapping is missing.");
    return { ...row, properties_item_id: mapped };
  });
  const cmd: ConfirmationCommand = {
    ...input,
    action: "confirm",
    actorId: scope.userId,
    supplierId: header.supplier,
    effectiveDate: header.effective,
    basis: header.basis,
    goodsValue: header.total,
    charges: normalize(input.charges, "source"),
    lines,
    route: {
      source: scope.source,
      properties: header.properties,
      destination: header.destination,
      entireLocationId: header.entire,
      number: header.number,
      currency: header.currency,
    },
  };
  return cmd;
}

async function verifyOtw(client: PoolClient, cmd: ConfirmationCommand, poId: number) {
  const { rowCount } = await client.query(
    `WITH expected AS (
    SELECT properties_item_id AS item,sum(quantity) AS qty,sum(relieved_value) AS amount
    FROM jsonb_to_recordset($1) AS l(properties_item_id int,quantity numeric,relieved_value numeric)
    GROUP BY properties_item_id
  ), actual AS (
    SELECT stock_item_id AS item,sum(quantity) AS qty,sum(line_total) AS amount
    FROM po_line_items WHERE po_id=$2 GROUP BY stock_item_id
  )
  SELECT p.id FROM purchase_orders p JOIN containers c ON c.id=p.container_id
    WHERE p.id=$2 AND p.company_id=$3 AND c.company_id=$3 AND p.currency=$4 AND p.items_total=$5
      AND p.status='Open' AND c.status='OTW' AND c.deleted_at IS NULL AND c.offload_date IS NULL
      AND NOT EXISTS(SELECT FROM intercompany_trades WHERE original_supplier_po_id=p.id)
      AND NOT EXISTS(SELECT FROM expected FULL JOIN actual USING(item)
        WHERE expected.qty IS DISTINCT FROM actual.qty OR expected.amount IS DISTINCT FROM actual.amount)
    FOR SHARE OF p,c`,
    [JSON.stringify(cmd.lines), poId, cmd.route.properties, cmd.route.currency, cmd.goodsValue],
  );
  if (rowCount !== 1) throw new DraftError("Properties OTW purchase order does not reconcile to the source.");
}

// Owns the transaction on an idle, scoped lease. Confirmation and OTW creation commit together.
export async function confirmSalesTransfer(
  client: PoolClient,
  scope: DraftScope,
  input: Confirmation,
  target: PropertiesHandoff | number,
) {
  return drizzle(client, { schema }).transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, scope.source);
      await authorizedApprover(client, scope);
      const handoff =
        typeof target === "number"
          ? await prepareProperties(client, scope, input.orderId, input.expectedVersion, target)
          : target;
      const command = await approvedSnapshot(client, scope, input, handoff.items);
      const result = await appendSalesTransferTx(client, command, {
        authorize: (_, cmd) => cmd.actorId === scope.userId && cmd.route.source === scope.source,
        post: async () => {
          const links = await postSourceTx(client, tx, scope, command);
          const poId = await handoff.createOtw(tx, command);
          await assertTransactionCompanyScope(tx, scope.source);
          await applyCharges(client, poId, command.route.properties, command.goodsValue, command.charges, []);
          await verifyOtw(client, command, poId);
          return [...links, { stage: "properties" as const, po_id: poId }];
        },
      });
      const {
        rows: [receipt],
      } = await client.query<{ poId: number; poNumber: string }>(
        `
      SELECT p.id AS "poId",p.po_number AS "poNumber" FROM sales_transfer_links l
      JOIN purchase_orders p ON p.id=l.po_id WHERE l.order_id=$1 AND l.version=$2
      AND l.stage='properties' AND p.company_id=$3`,
        [input.orderId, result.version, command.route.properties],
      );
      if (!receipt) throw new DraftError("Missing Properties purchase order.");
      return { ...result, ...receipt };
    },
    { isolationLevel: "serializable" },
  );
}
