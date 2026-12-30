import { COMPANY } from "@shared/knownCompanies";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { assertTestCutoverDatabase } from "../propertiesTestCutoverAuthority";
import {
  productionOtwDatabase,
  productionOtwTarget,
  type ProductionDatabaseIdentity,
} from "./propertiesProductionCutoverApproval";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getDatabaseScopeRuntimeContext } from "../../security/databaseScopeRuntimeContext";
import { HistoricalLifecycleRefusal } from "./historicalLifecycleRefusal";
import type { EditIdentity, Trade } from "../tradeSyncLoadTradeTx";

type Operation =
  | "receipt"
  | "receipt-correction"
  | "locked-freight"
  | "initial-freight"
  | "additional-carrier-freight"
  | "goods-adjustment"
  | "payment"
  | "sale";
const active = new WeakMap<DbTransaction, { tradeId: number; operation: Operation }>();

/** A verified committed conversion may be received on its original database.
 * Production freight access is restricted to an already locked Lubumbashi
 * destination. A distinct initial-freight grant permits only the first unpaid
 * carrier charge on a verified unreceived trade. Neither grants goods editing.
 */
export function hasCommittedHistoricalLifecycleAuthority(tx: DbTransaction, tradeId: number, operation?: Operation) {
  const capability = active.get(tx);
  return (
    capability?.tradeId === tradeId &&
    (operation ? capability.operation === operation : capability.operation !== "receipt-correction")
  );
}
export async function withCommittedHistoricalLifecycleTx<T>(
  tx: DbTransaction,
  trade: Trade,
  identity: EditIdentity,
  operation: Operation,
  work: () => Promise<T>
): Promise<T> {
  const pair = verifyLifecycleAccess(tx, trade, identity, operation);
  const { database, eventType, committedEvidence } = await conversionEvidence(tx, trade, operation);
  await tx.execute(
    sql`SELECT set_config('app.authorized_company_ids',${pair
      .slice()
      .sort((a, b) => a - b)
      .join(",")},true)`
  );
  await assertTransactionCompanyScope(tx, identity.initiatingCompanyId);
  // Recheck the current account, including the role in the initiating
  // company. The enclosing API independently checks trade access.
  const authorized = await tx.execute<{ ok: boolean }>(sql`SELECT EXISTS(
    SELECT 1 FROM users u WHERE u.id=${identity.actorUserId} AND u.active
      AND ((${identity.actorRole}='Developer' AND (to_jsonb(u)->>'role'='Developer'
        OR EXISTS(SELECT 1 FROM user_company_roles r WHERE r.user_id=u.id AND r.role='Developer')))
       OR (${identity.actorRole} IN ('Admin','Owner') AND EXISTS(
          SELECT 1 FROM user_company_roles r WHERE r.user_id=u.id
            AND r.company_id=${identity.initiatingCompanyId}
            AND (r.role='Owner' OR (${operation} NOT IN ('initial-freight','additional-carrier-freight') AND r.role='Admin')))))
  ) AS ok`);
  if (authorized.rows[0]?.ok !== true) throw new Error("Current linked lifecycle role could not be verified");
  const recorded = await tx.execute<{ ok: boolean }>(sql`SELECT EXISTS(
    SELECT 1 FROM intercompany_trades t
    JOIN properties_purchasing_enrollments e ON e.erp_company_id=t.destination_company_id
      AND e.properties_company_id=t.source_company_id AND e.relationship_id=t.relationship_id
    JOIN intercompany_import_batch_containers bc ON bc.trade_id=t.id AND bc.physical_container_id=t.physical_container_id
    JOIN intercompany_import_batches b ON b.id=bc.batch_id AND b.origin_kind='historical-po'
    JOIN intercompany_audit_events a ON a.source_company_id=t.source_company_id
      AND a.event_type=${eventType}
    WHERE t.id=${trade.id} AND t.state='active' AND t.source_company_id=${trade.sourceCompanyId}
      AND t.destination_company_id=${trade.destinationCompanyId} AND t.physical_container_id=${trade.physicalContainerId}
      AND a.payload->>'committed'='true' AND a.payload->>'database'=${database}
      AND (${committedEvidence})
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(a.payload#>'{otwSummary,containers}') c
        WHERE c->>'tradeId'=t.id::text AND c->>'containerId'=t.physical_container_id::text
          AND c->>'destinationPoId'=t.destination_po_id::text AND c->>'sourcePoId'=t.original_supplier_po_id::text
          AND c->>'manifestDigest'=b.file_sha256)
  ) AS ok`);
  if (recorded.rows[0]?.ok !== true)
    throw new Error("No verified committed conversion evidence for this historical trade on the current database");
  if (operation === "locked-freight") await verifyLockedOrder(tx, trade);
  if (operation === "additional-carrier-freight") await verifyUnreceivedCarrierOrder(tx, trade);
  active.set(tx, { tradeId: trade.id, operation });
  try {
    return await work();
  } finally {
    active.delete(tx);
  }
}

/** The destination corrects its own receipt; only the source's Owner or Developer adds freight. */
function isOperationRefused(operation: Operation, identity: EditIdentity, trade: Trade) {
  if (operation === "receipt-correction") return identity.initiatingCompanyId !== trade.destinationCompanyId;
  if (operation !== "initial-freight" && operation !== "additional-carrier-freight") return false;
  return (
    identity.initiatingCompanyId !== trade.sourceCompanyId ||
    !hasRolePermission(identity.actorRole, "company.owner_or_developer")
  );
}

function verifyLifecycleAccess(tx: DbTransaction, trade: Trade, identity: EditIdentity, operation: Operation) {
  if (
    active.has(tx) ||
    !hasRolePermission(identity.actorRole, "company.privileged") ||
    ![trade.sourceCompanyId, trade.destinationCompanyId].includes(identity.initiatingCompanyId) ||
    isOperationRefused(operation, identity, trade)
  )
    throw new Error("Verified linked historical lifecycle authority required");
  const scope = getDatabaseScopeRuntimeContext();
  const pair = [trade.sourceCompanyId, trade.destinationCompanyId];
  if (
    scope?.kind !== "tenant" ||
    scope.scopeMode !== "authorized-companies" ||
    scope.companyId !== identity.initiatingCompanyId ||
    pair.some((id) => id !== scope.companyId && !scope.authorizedCompanyIds.includes(id))
  )
    throw new Error("Verified historical lifecycle company pair required");
  return pair;
}
/** The production database this transaction runs on, proven to be the primary under the tenant role. */
async function primaryProductionDatabaseTx(tx: DbTransaction) {
  const production = productionOtwDatabase(
    (
      await tx.execute<ProductionDatabaseIdentity>(sql`
        SELECT current_database() AS db, system_identifier::text AS cluster,
          NOT pg_is_in_recovery() AS "primary", NOT (rolsuper OR rolbypassrls) AS "rlsRole"
        FROM pg_control_system(), pg_roles WHERE rolname=current_user
      `)
    ).rows[0]
  );
  if (!production) throw new Error("Verified primary production database required");
  return production;
}

async function conversionEvidence(tx: DbTransaction, trade: Trade, operation: Operation) {
  // Verify the primary database identity recorded by the original cutover.
  const freight = operation === "locked-freight";
  const initial = operation === "initial-freight";
  const additional = operation === "additional-carrier-freight";
  const productionTarget = productionOtwTarget();
  if (
    (freight && !productionTarget) ||
    ((freight || (initial && productionTarget)) &&
      (trade.sourceCompanyId !== COMPANY.HASSAN_PROPERTIES || trade.destinationCompanyId !== COMPANY.HADI))
  )
    throw new HistoricalLifecycleRefusal("Locked freight requires the original Properties to Lubumbashi trade");
  if (additional && productionTarget && trade.sourceCompanyId !== COMPANY.HASSAN_PROPERTIES)
    throw new Error("Verified Hassan Trading source required for additional carrier freight");
  const productionOperation =
    operation === "receipt" || operation === "receipt-correction" || freight || initial || additional;
  const production = productionOperation && productionOtwTarget() ? await primaryProductionDatabaseTx(tx) : null;
  const database =
    production?.database ??
    assertTestCutoverDatabase(
      (await tx.execute<{ db: string }>(sql`SELECT current_database() AS db`)).rows[0]?.db ?? ""
    );
  const eventType = production
    ? "properties-production-otw-cutover-committed"
    : "properties-isolated-test-cutover-committed";
  const committedEvidence = production
    ? sql`a.payload->>'version'='properties-production-otw-v1'
        AND a.payload->>'systemIdentifier'=${production.systemIdentifier}
        AND a.event_key='properties-production-otw-cutover:v1:'||a.source_reference
        AND a.payload#>>'{independentConsolidation,passed}'='true'`
    : sql`a.payload->>'productionActivationAuthorized'='false'`;
  return { database, eventType, committedEvidence };
}
async function verifyLockedOrder(tx: DbTransaction, trade: Trade) {
  const eligible = await tx.execute<{ ok: boolean }>(sql`SELECT EXISTS(
      SELECT 1 FROM public.intercompany_trades t
      JOIN public.purchase_orders p ON p.id=t.destination_po_id AND p.company_id=t.destination_company_id
      JOIN public.vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
      WHERE t.id=${trade.id} AND t.destination_company_id=1 AND t.source_company_id=13
        AND t.state='active' AND p.status='Open' AND p.container_id=t.physical_container_id
        AND least(v.voucher_date,v.effective_date)<=public.erp_management_locked_through(p.company_id)
        AND NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=t.id)
    ) AS ok`);
  if (eligible.rows[0]?.ok !== true)
    throw new HistoricalLifecycleRefusal("An unreceived PO with a locked original voucher is required");
}

/** A newly incurred amount need not change the original date or voucher.
 * The eligible original PO pair must remain unreceived and unmodified. */
async function verifyUnreceivedCarrierOrder(tx: DbTransaction, trade: Trade) {
  const eligible = await tx.execute<{ ok: boolean }>(sql`SELECT EXISTS(
      SELECT 1 FROM public.intercompany_trades t
      JOIN public.purchase_orders p ON p.id=t.destination_po_id AND p.company_id=t.destination_company_id
      JOIN public.vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
      JOIN public.purchase_orders s ON s.id=t.original_supplier_po_id AND s.company_id=t.source_company_id
      JOIN public.containers c ON c.id=t.physical_container_id AND c.company_id=t.source_company_id
      WHERE t.id=${trade.id} AND t.state='active' AND p.status='Open' AND s.status='Open'
        AND c.status='OTW' AND c.deleted_at IS NULL AND p.container_id=t.physical_container_id
        AND s.container_id=t.physical_container_id AND v.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.intercompany_destination_receipts r WHERE r.trade_id=t.id)
    ) AS ok`);
  if (eligible.rows[0]?.ok !== true)
    throw new HistoricalLifecycleRefusal("Additional carrier freight requires a verified unreceived original PO pair");
}
