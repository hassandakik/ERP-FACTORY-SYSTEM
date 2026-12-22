import { and, eq, sql } from "drizzle-orm";
import { intercompanyAuditEvents, ledgerAccounts } from "@shared/schema";
import type { DatabaseOrTransaction } from "../../db";
import { auditDigest, exactAmount } from "./payment-core/cutoverAuditCore";
import { lastEffectiveFreightTx, freightCreditorChoices } from "./historicalFreightReallocation";
import { defined } from "@shared/defined";

export const FREIGHT_HANDOVER_EVENT = "properties-historical-freight-account-handover";
export const freightHandoverKey = (propertiesId: number, accountId: number) =>
  "properties-freight-handover:v1:" + propertiesId + ":" + accountId;
type Manifest = {
  version: string;
  container: { id: number };
  originalPo: {
    id: number;
    companyId: number;
    freightPaidBy: string;
    freight: string;
    freightParentAccountId: number | null;
  };
  periodicEvidence?: {
    mode: string;
    originalParentCompanyId?: number;
    freightAccountId: number | null;
    freightCredit: string;
  } | null;
  sourcePoId: number;
  destinationPoId: number;
};
function originalFreightOwner(m: Manifest) {
  const e = m.periodicEvidence;
  return e?.mode === "legacy-subsidiary-periodic"
    ? e.originalParentCompanyId
    : e?.mode === "legacy-periodic"
      ? m.originalPo.companyId
      : null;
}
export function originalFreightIdentity(payload: unknown, tradeId: number, containerId: number) {
  const p = payload as { manifestDigest?: string; tradeId?: number; manifest?: Manifest };
  const m = p?.manifest;
  if (
    !m ||
    m.version !== "historical-po-source-manifest-v2" ||
    m.container.id !== containerId ||
    p.tradeId !== tradeId ||
    p.manifestDigest !== auditDigest(m)
  )
    throw new Error("Original historical freight evidence is invalid");
  return freightIdentityFromManifest(m, p.manifestDigest);
}

async function readOriginalHistoricalFreightContext(
  tx: DatabaseOrTransaction,
  input: { tradeId: number; containerId: number; propertiesId: number }
) {
  const [event] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "properties-historical-otw:v1:" + input.containerId),
        eq(intercompanyAuditEvents.sourceCompanyId, input.propertiesId),
        eq(intercompanyAuditEvents.eventType, "properties-historical-otw-converted"),
        eq(intercompanyAuditEvents.sourceReference, String(input.tradeId))
      )
    )
    .limit(1);
  if (!event) throw new Error("Original converted PO evidence missing");
  const identity = originalFreightIdentity(event.payload, input.tradeId, input.containerId);
  if (identity.payer === "supplier")
    return { ...identity, successorAccountId: null, accountName: null, handoverEventId: null, freightEditable: true };
  const [handover] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, freightHandoverKey(input.propertiesId, identity.originalAccountId)),
        eq(intercompanyAuditEvents.eventType, FREIGHT_HANDOVER_EVENT),
        eq(intercompanyAuditEvents.sourceCompanyId, input.propertiesId)
      )
    )
    .limit(1);
  const evidence = handover?.payload as
    | {
        version?: number;
        formerParentId?: number;
        propertiesId?: number;
        originalAccountId?: number;
        successorAccountId?: number;
        tradeIds?: number[];
        effectiveDate?: string;
      }
    | undefined;
  if (
    !handover ||
    !evidence ||
    (evidence.version !== 1 && evidence.version !== 2) ||
    evidence.formerParentId !== identity.originalOwnerId ||
    evidence.propertiesId !== input.propertiesId ||
    evidence.originalAccountId !== identity.originalAccountId ||
    !Number.isSafeInteger(evidence.successorAccountId) ||
    !evidence.tradeIds?.includes(input.tradeId)
  )
    return { ...identity, successorAccountId: null, accountName: null, handoverEventId: null, freightEditable: false };
  const id = defined(evidence.successorAccountId, "successor account id");
  const [account] = await tx
    .select({
      id: ledgerAccounts.id,
      name: ledgerAccounts.name,
      active: ledgerAccounts.active,
      deletedAt: ledgerAccounts.deletedAt,
      accountType: ledgerAccounts.accountType,
    })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.id, id), eq(ledgerAccounts.companyId, input.propertiesId)))
    .limit(1);
  validateMigratedCreditor(account);
  // A receipt/cost revision must use a verified immutable handover, not a
  // guessed account name or a client-supplied account ID.
  const valid = await tx.execute<{ ok: boolean }>(
    sql`SELECT public.properties_freight_handover_ok(${handover.id},${input.tradeId},${id}) AS ok`
  );
  if (valid.rows[0]?.ok !== true) throw new Error("Migrated freight account handover evidence does not reconcile");
  return {
    ...identity,
    successorAccountId: id,
    accountName: account.name,
    handoverEventId: handover.id,
    freightEditable: true,
  };
}

/** The original payer is preserved separately from the effective creditor. */
export async function readHistoricalFreightContext(
  tx: DatabaseOrTransaction,
  input: { tradeId: number; containerId: number; propertiesId: number },
  includeChoices = false
) {
  const original = await readOriginalHistoricalFreightContext(tx, input);
  const effective = await lastEffectiveFreightTx(tx, input.tradeId);
  const choices = includeChoices ? await freightCreditorChoices(tx, input.tradeId, input.propertiesId) : undefined;
  const unchanged = {
    ...original,
    originalPayer: original.payer,
    originalSuccessorAccountId: original.successorAccountId,
    effectiveCorrection: false,
    creditorChoices: choices,
  };
  if (!effective) return unchanged;
  if (!original.freightEditable) throw new Error("Original freight handover must remain verified");
  const verified = await tx.execute<{
    ok: boolean;
  }>(sql`SELECT public.properties_historical_cost_chain_ok(${input.tradeId},NULL::date,
      (SELECT confirmed_landed_cost FROM intercompany_import_batch_containers WHERE trade_id=${input.tradeId})) AS ok`);
  if (verified.rows[0]?.ok !== true) throw new Error("Effective freight creditor revision chain failed reconciliation");
  const account =
    effective.accountId === null
      ? null
      : (
          await tx
            .select({ name: ledgerAccounts.name })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, effective.accountId), eq(ledgerAccounts.companyId, input.propertiesId)))
            .limit(1)
        )[0];
  if (effective.accountId !== null && !account) throw new Error("Effective freight account missing");
  return {
    ...unchanged,
    payer: effective.payer,
    successorAccountId: effective.accountId,
    accountName: account?.name ?? null,
    freightEditable: true,
    effectiveCorrection: true,
  };
}

function freightIdentityFromManifest(
  m: Manifest,
  manifestDigest: string
) {
  if (m.originalPo.freightPaidBy === "supplier")
    return {
      payer: "supplier" as const,
      originalAccountId: null,
      originalOwnerId: null,
      originalFreight: exactAmount(m.originalPo.freight ?? "0").toFixed(2),
      manifestDigest,
    };
  const e = m.periodicEvidence,
    accountId = e?.freightAccountId;
  const owner = originalFreightOwner(m);
  if (
    m.originalPo.freightPaidBy !== "parent" ||
    !e ||
    !accountId ||
    !owner ||
    m.originalPo.freightParentAccountId !== accountId ||
    !exactAmount(e.freightCredit).eq(exactAmount(m.originalPo.freight)) ||
    !exactAmount(e.freightCredit).gt(0)
  )
    throw new Error("Original freight creditor must be reviewed before editing");
  return {
    payer: "parent" as const,
    originalAccountId: accountId,
    originalOwnerId: owner,
    originalFreight: exactAmount(e.freightCredit).toFixed(2),
    manifestDigest,
  };
}

function validateMigratedCreditor(account: {
  id: number;
  name: string;
  active: boolean;
  deletedAt: Date | null;
  accountType: string;
}) {
  if (
    !account ||
    !account.active ||
    account.deletedAt ||
    !["Liability", "Current Liability"].includes(account.accountType)
  )
    throw new Error("Migrated Properties freight creditor is unavailable");
}
