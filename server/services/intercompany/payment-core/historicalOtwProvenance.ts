import { eq, sql } from "drizzle-orm";
import { intercompanyImportBatches, intercompanyImportBatchContainers, intercompanyAuditEvents } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { auditDigest } from "./cutoverAuditCore";
import { assertHistoricalPolicySnapshot, historicalPolicySnapshot } from "./historicalLifecyclePolicy";

export const HISTORICAL_OTW_EVENT = "properties-historical-otw-converted";
export const historicalOtwKey = (containerId: number) => "properties-historical-otw:v1:" + containerId;

export async function isHistoricalOtwTradeTx(tx: DbTransaction, tradeId: number) {
  const [origin] = await tx
    .select({ kind: intercompanyImportBatches.originKind })
    .from(intercompanyImportBatchContainers)
    .innerJoin(intercompanyImportBatches, eq(intercompanyImportBatches.id, intercompanyImportBatchContainers.batchId))
    .where(eq(intercompanyImportBatchContainers.tradeId, tradeId));
  return origin?.kind === "historical-po";
}
export async function verifyHistoricalOtwManifestTx(
  tx: DbTransaction,
  input: {
    tradeId: number;
    containerId: number;
    sourceCompanyId: number;
    sourcePoId: number;
    destinationPoId: number;
    manifestDigest: string;
    landedCost: string | null;
    lineIds: number[];
    policy: Parameters<typeof historicalPolicySnapshot>[0];
    destinationPurchaseVoucherId: number | null;
  }
) {
  const [event] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, historicalOtwKey(input.containerId)));
  if (
    !event ||
    event.eventType !== HISTORICAL_OTW_EVENT ||
    event.sourceCompanyId !== input.sourceCompanyId ||
    event.sourceReference !== String(input.tradeId)
  )
    throw new Error("Historical conversion evidence missing");
  const payload = event.payload as {
    manifestDigest?: string;
    tradeId?: number;
    noNewExternalLiability?: boolean;
    technicalProfitNetting?: boolean;
    manifest?: {
      version?: string;
      accountingPolicy?: unknown;
      destinationPurchaseVoucherId?: number;
      container?: { id?: number };
      sourcePoId?: number;
      destinationPoId?: number;
      confirmedLandedCost?: string;
      lineLinks?: Array<{ originalPoLineId: number }>;
      periodicEvidence?: { mode?: string; purchaseAccountId?: number } | null;
      capitalization?: { mode?: string } | null;
    };
  };
  const m = payload.manifest;
  if (
    !m ||
    payload.tradeId !== input.tradeId ||
    payload.noNewExternalLiability !== true ||
    payload.technicalProfitNetting !== true ||
    payload.manifestDigest !== input.manifestDigest ||
    auditDigest(m) !== input.manifestDigest ||
    m.container?.id !== input.containerId ||
    m.sourcePoId !== input.sourcePoId ||
    m.destinationPoId !== input.destinationPoId ||
    !m.confirmedLandedCost ||
    !input.landedCost ||
    !Array.isArray(m.lineLinks) ||
    m.lineLinks
      .map((l) => l.originalPoLineId)
      .sort((a, b) => a - b)
      .join(",") !== [...input.lineIds].sort((a, b) => a - b).join(",")
  )
    throw new Error("Historical conversion evidence failed integrity checks");
  if (
    m.version !== "historical-po-source-manifest-v2" ||
    m.destinationPurchaseVoucherId !== input.destinationPurchaseVoucherId
  )
    throw new Error("Historical purchase posting identity changed");
  assertHistoricalPolicySnapshot(m.accountingPolicy, input.policy);
  const chain = await tx.execute<{ ok: boolean }>(
    sql`SELECT public.properties_historical_cost_chain_ok(${input.tradeId},NULL::date,${input.landedCost}::numeric) AS ok`
  );
  if (chain.rows[0]?.ok !== true)
    throw new Error("Historical landed cost revision chain failed exact accounting verification");
  const periodic = m.periodicEvidence;
  if (
    periodic &&
    (periodic.mode === "legacy-periodic" || periodic.mode === "legacy-subsidiary-periodic") &&
    typeof periodic.purchaseAccountId === "number" &&
    Number.isSafeInteger(periodic.purchaseAccountId) &&
    periodic.purchaseAccountId > 0 &&
    !m.capitalization
  )
    return { mode: "historical-periodic" as const, accountId: periodic.purchaseAccountId };
  if (!periodic && (m.capitalization?.mode === "direct-git" || m.capitalization?.mode === "purchase-and-git"))
    return { mode: "git" as const, accountId: null };
  throw new Error("Historical conversion accounting basis is missing or conflicting");
}
