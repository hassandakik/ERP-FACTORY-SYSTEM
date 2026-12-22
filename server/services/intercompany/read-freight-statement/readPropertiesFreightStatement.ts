import type { PartyBalance } from "../../accounting/balances/ledgerBalanceEngineTypes";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, intercompanyAuditEvents, ledgerAccounts, vouchers, voucherEntries } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { getAccessibleCompanyIds } from "../../../security/companyAccessBoundary";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { auditDigest, exactAmount, validCutoverDate } from "../payment-core/cutoverAuditCore";
import { buildFreightStatementContinuity, type FreightStatementVoucher } from "./freightStatementContinuity";
import { FREIGHT_HANDOVER_EVENT, freightHandoverKey } from "../historicalFreightAccount";
import { withinTrustedPair } from "../getTradingSetup";

const LIMIT = 5000;
const id = z.number().int().positive().safe();
const handover = z.object({
  propertiesId: id,
  formerParentId: id,
  successorAccountId: id,
  originalAccountId: id,
  originalVoucherIds: z.array(id).max(LIMIT),
  postedVoucherIds: z.array(id).max(2),
  historyEntryCount: z.number().int().nonnegative().max(LIMIT),
  historyDigest: z.string().regex(/^[a-f0-9]{64}$/),
  signedBalance: z.string().regex(/^-?\d+\.\d{2}$/),
  effectiveDate: z.string().refine(validCutoverDate),
  originalVoucherOwnershipPreserved: z.literal(true),
});

function accountRows(tx: DbTransaction, ledger: number, company: number) {
  return tx
    .select({ entry: voucherEntries, voucher: vouchers })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(vouchers.id, voucherEntries.voucherId))
    .where(
      and(
        eq(voucherEntries.ledgerAccountId, ledger),
        eq(voucherEntries.companyId, company),
        eq(vouchers.companyId, company)
      )
    )
    .orderBy(voucherEntries.id)
    .limit(LIMIT + 1);
}

function visibleVoucherRows(hits: Awaited<ReturnType<typeof accountRows>>, origin: FreightStatementVoucher["origin"]) {
  const rows = new Map<number, FreightStatementVoucher>();
  for (const { entry, voucher } of hits) {
    if (voucher.optional || voucher.deletedAt) continue;
    if (voucher.currency !== "USD" || (entry.transactionCurrency && entry.transactionCurrency !== "USD"))
      throw new Error("Freight history includes non-USD movements requiring review");
    const row = rows.get(voucher.id) ?? {
      id: voucher.id,
      date: voucher.effectiveDate ?? voucher.voucherDate,
      number: voucher.voucherNumber,
      type: voucher.voucherType,
      description: voucher.description,
      narration: null,
      debit: "0",
      credit: "0",
      origin,
    };

    collectNarratives();
    row.debit = exactAmount(row.debit)
      .plus(exactAmount(entry.baseDebitAmount ?? entry.debitAmount ?? "0"))
      .toFixed(2);
    row.credit = exactAmount(row.credit)
      .plus(exactAmount(entry.baseCreditAmount ?? entry.creditAmount ?? "0"))
      .toFixed(2);
    rows.set(row.id, row);

    function collectNarratives() {
      if (entry.narration?.trim()) {
        const narratives = new Set((row.narration ?? "").split(" | ").filter(Boolean));
        narratives.add(entry.narration.trim());
        row.narration = [...narratives].join(" | ");
      }
    }
  }
  return [...rows.values()];
}

export async function readPropertiesFreightStatement(input: {
  accountId: number;
  companyId: number;
  userId: string;
  role: string;
}) {
  if (!hasRolePermission(input.role, "system.developer")) return null;
  const { accountId, companyId, userId } = input;
  const allowed = await getAccessibleCompanyIds(userId);
  if (!allowed.has(companyId)) return null;
  const [properties] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.companyType, "properties"), eq(companies.active, true)))
    .limit(1);
  if (!properties) return null;
  const availability = await db.execute<{ present: boolean }>(
    sql`SELECT to_regclass('public.intercompany_audit_events') IS NOT NULL AS present`
  );
  if (!availability.rows[0]?.present) return null;

  const events = await db
    .select({
      payload: intercompanyAuditEvents.payload,
      key: intercompanyAuditEvents.eventKey,
    })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.sourceCompanyId, companyId),
        eq(intercompanyAuditEvents.eventType, FREIGHT_HANDOVER_EVENT),
        sql`${intercompanyAuditEvents.payload}->>'successorAccountId' = ${String(accountId)}`
      )
    )
    .limit(2);
  if (events.length !== 1) return null;
  // A version 2 (statement handover) successor already holds the complete
  // mirrored statement in Properties; there is no history to stitch in.
  if ((events[0].payload as { version?: unknown } | null)?.version === 2) return null;
  const parsed = handover.safeParse(events[0].payload);
  if (!parsed.success) throw new Error("Freight history evidence is incomplete");
  const info = parsed.data;
  if (
    info.propertiesId !== companyId ||
    info.successorAccountId !== accountId ||
    info.formerParentId === companyId ||
    !allowed.has(info.formerParentId) ||
    events[0].key !== freightHandoverKey(companyId, info.originalAccountId)
  )
    return null;
  return withinTrustedPair(companyId, [info.formerParentId], () =>
    db.transaction(
      async (tx) => {
        const [original] = await tx
          .select({ name: ledgerAccounts.name })
          .from(ledgerAccounts)
          .where(
            and(
              eq(ledgerAccounts.id, info.originalAccountId),
              eq(ledgerAccounts.companyId, info.formerParentId),
              eq(ledgerAccounts.active, false),
              isNull(ledgerAccounts.deletedAt)
            )
          )
          .limit(1);
        if (!original) throw new Error("Original freight statement could not be verified");
        // Read the entire former ledger, not just the archived IDs. A later
        // pair of offsetting entries would otherwise be invisible in history.
        const formerRows = await accountRows(tx, info.originalAccountId, info.formerParentId);
        if (formerRows.length > LIMIT) throw new Error("Original freight history exceeds the safe preview limit");
        const originalIds = new Set(info.originalVoucherIds);
        const originals = formerRows.filter(({ voucher }) => originalIds.has(voucher.id));
        const formerBridge = visibleVoucherRows(
          formerRows.filter(({ voucher }) => !originalIds.has(voucher.id)),
          "original"
        );
        const hasBalance = !exactAmount(info.signedBalance).isZero();
        const bridge = formerBridge[0];
        if (
          info.postedVoucherIds.length !== (hasBalance ? 2 : 0) ||
          formerRows.some(({ voucher }) => !originalIds.has(voucher.id) && voucher.id !== info.postedVoucherIds[0]) ||
          isBridgeInconsistent(hasBalance, formerBridge, bridge, info)
        )
          throw new Error("Former freight handover or subsequent entries do not reconcile");
        if (originals.length !== info.historyEntryCount || auditDigest(originals) !== info.historyDigest)
          throw new Error("Original freight entries no longer match the verified handover");
        const current = await accountRows(tx, accountId, companyId);
        if (current.length > LIMIT) throw new Error("Freight history exceeds the safe preview limit");
        const previous = await getPartyBalance(tx, {
          companyId: info.formerParentId,
          kind: "ledger",
          id: info.originalAccountId,
        });
        const next = await getPartyBalance(tx, {
          companyId,
          kind: "ledger",
          id: accountId,
        });

        const { oldBalance, newBalance } = validateOpeningBalances(previous, next);
        const newRows = visibleVoucherRows(current, "properties");
        if (
          hasBalance &&
          !newRows.some((row) => row.id === info.postedVoucherIds[1] && row.date === info.effectiveDate)
        )
          throw new Error("Properties freight bridge posting date does not reconcile");
        return {
          accountId,
          companyId,
          originalAccountId: info.originalAccountId,
          originalName: original.name,
          effectiveDate: info.effectiveDate,
          displayOnly: true as const,
          ...buildFreightStatementContinuity({
            opening: oldBalance.masterOpening,
            transferred: info.signedBalance,
            current: newBalance.historicalBaseClosing,
            bridgeId: info.postedVoucherIds[1] ?? null,
            oldRows: visibleVoucherRows(originals, "original"),
            newRows,
          }),
        };
      },
      { isolationLevel: "repeatable read" }
    )
  );
}

function isBridgeInconsistent(
  hasBalance: boolean,
  formerBridge: FreightStatementVoucher[],
  bridge: FreightStatementVoucher,
  info: { postedVoucherIds: number[]; effectiveDate: string; signedBalance: string }
) {
  return hasBalance
    ? formerBridge.length !== 1 ||
        !bridge ||
        bridge.id !== info.postedVoucherIds[0] ||
        bridge.date !== info.effectiveDate ||
        !exactAmount(bridge.debit).minus(exactAmount(bridge.credit)).eq(exactAmount(info.signedBalance).negated())
    : formerBridge.length !== 0;
}

function validateOpeningBalances(oldBalance: PartyBalance | null, newBalance: PartyBalance | null) {
  if (
    !oldBalance ||
    !newBalance ||
    oldBalance.openingSideAssumed ||
    !exactAmount(oldBalance.historicalBaseClosing).isZero() ||
    !exactAmount(oldBalance.closing).isZero() ||
    !exactAmount(newBalance.masterOpening).isZero()
  )
    throw new Error("Freight opening balances cannot be verified");
  return { oldBalance, newBalance };
}
