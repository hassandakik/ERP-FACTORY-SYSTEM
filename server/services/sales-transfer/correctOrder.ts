import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { z } from "zod";
import * as schema from "@shared/schema";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { DraftError, inventoryRows, type DraftScope } from "./draftCatalog";
import { appendSalesTransferTx, type ReverseCommand } from "./orderHistory.mjs";
import { restoreIssue } from "./restoreIssue";
import { withdrawPurchase } from "./withdrawPurchase";
import { saveDraft } from "./saveDraft";

export const correctionInput = {
  body: z.strictObject({
    source: z.number().int().positive(),
    orderId: z.uuid(),
    version: z.number().int().positive(),
    requestKey: z.uuid(),
    mode: z.enum(["reverse", "replace"]),
    date: z.iso.date(),
    reason: z.string().trim().min(3).max(180),
    evidence: z.string().trim().min(8).max(700),
    confirmGoodsNotReceived: z.literal(true),
    confirmNoRealCashReversal: z.literal(true),
  }),
};
type Input = z.infer<typeof correctionInput.body>;

async function snapshot(db: PoolClient, scope: DraftScope, input: Input) {
  const {
    rows: [h],
  } = await db.query<{
    properties: number;
    destination: number;
    number: string;
    entire: number | null;
    state: string;
    amount: string;
    supplier: number;
  }>(
    `
 SELECT o.properties_company_id AS properties,o.destination_company_id AS destination,o.order_number AS number,
 o.entire_location_id AS entire,r.state,r.goods_value::text AS amount,r.supplier_id AS supplier
 FROM sales_transfer_orders o JOIN sales_transfer_revisions r ON r.order_id=o.id
 WHERE o.id=$1 AND o.source_company_id=$2 AND r.version=$3 AND o.currency='USD' AND r.inventory_basis='periodic'
 AND r.effective_date<=$4::date AND $4::date<=current_date AND r.state IN ('properties_otw','destination_otw')`,
    [input.orderId, scope.source, input.version, input.date],
  );
  if (!h || ![scope.source, h.properties, h.destination].every((id) => scope.companies.includes(id)))
    throw new DraftError("Choose an accessible in-transit order and a valid posting date.");
  const companies =
    h.state === "destination_otw" ? [scope.source, h.properties, h.destination] : [scope.source, h.properties];
  const roles = await db.query<{ company_id: number; role: string }>(
    `SELECT r.company_id,r.role FROM user_company_roles r JOIN users u ON u.id=r.user_id JOIN companies c ON c.id=r.company_id
 WHERE u.active AND c.active AND r.user_id=$1 AND r.company_id=ANY($2::int[]) AND r.assigned_location_id IS NULL
 AND (r.role='Owner' OR (r.role='Admin' AND r.company_id<>$3)) FOR SHARE OF r,u,c`,
    [scope.userId, companies, h.state === "destination_otw" ? h.properties : 0],
  );
  if (!companies.every((id) => roles.rows.some((row) => row.company_id === id)))
    throw new DraftError("Check company permissions. Resold orders require a Properties owner.");
  await db.query("SELECT set_config('app.authorized_company_ids',$1,true)", [companies.join(",")]);
  const { rows: lines } = await db.query<ReverseCommand["lines"][number]>(
    `SELECT location_id,stock_item_id,properties_item_id,destination_item_id,quantity::text,average_rate::text,relieved_value::text FROM sales_transfer_lines WHERE order_id=$1 AND version=$2 ORDER BY location_id,stock_item_id`,
    [input.orderId, input.version],
  );
  const { rows: charges } = await db.query<ReverseCommand["charges"][number]>(
    "SELECT charge_id,stage,account_id,amount::text,narration FROM sales_transfer_charges WHERE order_id=$1 AND version=$2 ORDER BY charge_id",
    [input.orderId, input.version],
  );
  const cmd: ReverseCommand = {
    action: "reverse",
    mode: input.mode,
    orderId: input.orderId,
    expectedVersion: input.version,
    requestKey: input.requestKey,
    effectiveDate: input.date,
    actorId: scope.userId,
    reason:
      (input.mode === "replace" ? "Replace with " + input.requestKey : "Reverse") +
      " · " +
      input.reason +
      " · " +
      input.evidence,
    evidence: input.evidence,
    basis: "periodic",
    supplierId: h.supplier,
    goodsValue: h.amount,
    lines,
    charges,
    route: {
      source: scope.source,
      properties: h.properties,
      destination: h.destination,
      entireLocationId: h.entire,
      currency: "USD",
      number: h.number,
    },
  };
  return {
    cmd,
    resold: h.state === "destination_otw",
    actorRole: roles.rows.find((r) => r.company_id === h.properties)!.role,
  };
}

async function replacement(db: PoolClient, scope: DraftScope, c: ReverseCommand) {
  const inventory = await inventoryRows(db, scope, [...new Set(c.lines.map((l) => l.location_id))]);
  const stock = new Map(inventory.map((i) => [i.locationId + ":" + i.itemId, i]));
  const lines = c.lines.map((l) => {
    const row = stock.get(l.location_id + ":" + l.stock_item_id);
    if (!row) throw new DraftError("Cannot prepare replacement stock.");
    return {
      locationId: l.location_id,
      itemId: l.stock_item_id,
      quantity: l.quantity,
      available: row.available,
      value: row.value,
    };
  });
  return saveDraft(db, scope, {
    source: scope.source,
    id: c.requestKey,
    requestKey: c.requestKey,
    version: 0,
    properties: c.route.properties,
    destination: c.route.destination,
    entire: c.route.entireLocationId,
    supplier: c.supplierId,
    date: c.effectiveDate,
    note: "Revision of " + c.route.number + " · Review costs and re-enter charges before confirmation.",
    lines,
  });
}

export async function correctOrder(db: PoolClient, scope: DraftScope, body: Input) {
  const input = correctionInput.body.parse(body);
  if (
    input.source !== scope.source ||
    !scope.canReview ||
    !scope.privileged ||
    !scope.costs ||
    scope.locationId !== null
  )
    throw new DraftError("Unrestricted sales transfer review access is required.");
  return drizzle(db, { schema }).transaction(
    async (tx) => {
      await assertTransactionCompanyScope(tx, scope.source);
      const { cmd, resold, actorRole } = await snapshot(db, scope, input);
      const result = await appendSalesTransferTx(db, cmd, {
        authorize: () => scope.userId === cmd.actorId,
        post: async () => {
          const linked = await withdrawPurchase(db, tx, cmd, resold, actorRole);
          return [...linked, ...(await restoreIssue(db, tx, cmd))];
        },
      });
      if (!result.replayed && input.mode === "replace") await replacement(db, scope, cmd);
      return { ...result, replacementId: input.mode === "replace" ? input.requestKey : null };
    },
    { isolationLevel: "serializable" },
  );
}
