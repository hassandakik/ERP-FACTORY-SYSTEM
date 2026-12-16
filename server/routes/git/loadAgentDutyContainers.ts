// Extracted from ./_helpersBuildAgentsForCompany.ts
import { db } from "../../db";
import {
  agentDeclarantMappings,
  bankAccounts,
  containers,
  ledgerAccounts,
  suppliers,
  voucherEntries,
  vouchers,
} from "../../../shared/schema";
import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { plusMoney, toMoney } from "../../lib/money";
import { fetchSpGitContainers } from "../../lib/spGitTracking";
import { fetchActiveContainers, type RawContainerRow } from "../../lib/gitHelpers";
import { OFFLOADED_STATUSES } from "./_helpersFifoAllocate";
import { loadLinkedPostedAgentDuties } from "../../services/intercompany/loadLinkedPostedAgentDuties";

export async function loadAgentDutyContainers(cid: number, activeRows?: RawContainerRow[]) {
  // Preserve the existing company-owned, offloaded inputs to the duty ledger
  // allocation. In-transit rows are previews, from Tracking's lifecycle-aware
  // read model (including authorized Properties-to-destination links).
  const active = activeRows ?? (await fetchActiveContainers([cid]));
  const rawContainers = await loadRawContainers(cid);

  // Use the same GIT source projection for Supplier Partner companies.
  // These duty fees are logistics estimates, not voucher entries. Existing
  // ledger matching and FIFO logic below remain the sole settlement logic.
  const hasDuty = (row: RawContainerRow) => !!row.agent?.trim() && Number(row.dutyFee) > 0;
  const project = (row: RawContainerRow) => ({
    id: row.id,
    containerNumber: row.containerNumber,
    companyId: row.companyId,
    numberPlate: row.numberPlate,
    offloadDate: row.offloadDate,
    borderDate: row.borderDate,
    createdAt: row.createdAt,
    transporter: row.transporter,
    location: row.trackingLocation,
    dutyFee: row.dutyFee,
    agent: row.agent,
    status: row.status,
    supplierName: row.supplierName,
    supplierCode: row.supplierCode,
  });
  const spContainers = (await fetchSpGitContainers([cid], { includeOffloaded: true }))
    .filter((row) => OFFLOADED_STATUSES.has(row.status) && hasDuty(row))
    .map(project);
  const transit = active.filter(
    (row) => (row.companyId === cid || row.linkedDestinationCompanyIds?.includes(cid)) && hasDuty(row)
  );
  const trackingOnlyIds = new Set(transit.filter((row) => row.companyId !== cid).map((row) => row.id));
  const baseAgentContainers = [...rawContainers, ...spContainers, ...transit.map(project)];
  const linkedPostedDuties = await loadLinkedPostedAgentDuties(cid);
  if (baseAgentContainers.length === 0 && linkedPostedDuties.length === 0) return { done: true as const, value: [] };

  // ── 3. Active mappings for this company + global (company_id IS NULL) ──
  const allMappings = await db
    .select()
    .from(agentDeclarantMappings)
    .where(
      and(
        eq(agentDeclarantMappings.active, true),
        or(eq(agentDeclarantMappings.companyId, cid), isNull(agentDeclarantMappings.companyId))
      )
    );

  // ── 4. Ledger accounts for this company ──
  // Also include any account explicitly referenced by the mappings for this company,
  // because an agent may be mapped to an account that lives under a different company ID
  // (e.g. a shared/parent-company agent account).
  const mappedAccountIds = allMappings.map((m) => m.ledgerAccountId).filter((id): id is number => id !== null);

  const allLedgerAccts = await db
    .select({
      id: ledgerAccounts.id,
      name: ledgerAccounts.name,
      openingBalance: ledgerAccounts.openingBalance,
      openingBalanceSide: ledgerAccounts.openingBalanceSide,
    })
    .from(ledgerAccounts)
    .where(
      and(
        or(
          eq(ledgerAccounts.companyId, cid),
          mappedAccountIds.length > 0 ? inArray(ledgerAccounts.id, mappedAccountIds) : sql`false`
        ),
        isNull(ledgerAccounts.deletedAt)
      )
    );

  // ── 5. Agent → ledger account resolution ──
  // Priority:
  //   1. Company-specific exact agent_name
  //   2. Company-specific alias
  //   3. Global (company_id IS NULL) exact agent_name
  //   4. Global alias
  //   5. Fuzzy ledger account name (fallback)
  function resolveAgent(agentName: string): {
    accountId: number | null;
    accountName: string | null;
    confidence: "exact" | "fuzzy" | "unmapped";
  } {
    const norm = agentName.trim().toLowerCase();

    const byCompanyName = allMappings.find((m) => m.companyId === cid && m.agentName.trim().toLowerCase() === norm);
    if (byCompanyName?.ledgerAccountId) {
      const acc = allLedgerAccts.find((a) => a.id === byCompanyName.ledgerAccountId);
      if (acc) return { accountId: acc.id, accountName: acc.name, confidence: "exact" };
    }

    const byCompanyAlias = allMappings.find(
      (m) => m.companyId === cid && (m.aliases as string[]).some((al) => al.trim().toLowerCase() === norm)
    );
    if (byCompanyAlias?.ledgerAccountId) {
      const acc = allLedgerAccts.find((a) => a.id === byCompanyAlias.ledgerAccountId);
      if (acc) return { accountId: acc.id, accountName: acc.name, confidence: "exact" };
    }

    const byGlobalName = allMappings.find((m) => m.companyId === null && m.agentName.trim().toLowerCase() === norm);
    if (byGlobalName?.ledgerAccountId) {
      const acc = allLedgerAccts.find((a) => a.id === byGlobalName.ledgerAccountId);
      if (acc) return { accountId: acc.id, accountName: acc.name, confidence: "exact" };
    }

    const byGlobalAlias = allMappings.find(
      (m) => m.companyId === null && (m.aliases as string[]).some((al) => al.trim().toLowerCase() === norm)
    );
    if (byGlobalAlias?.ledgerAccountId) {
      const acc = allLedgerAccts.find((a) => a.id === byGlobalAlias.ledgerAccountId);
      if (acc) return { accountId: acc.id, accountName: acc.name, confidence: "exact" };
    }

    const fuzzy = allLedgerAccts.find((acc) => {
      const an = acc.name.trim().toLowerCase();
      return an.includes(norm) || norm.includes(an);
    });
    if (fuzzy) return { accountId: fuzzy.id, accountName: fuzzy.name, confidence: "fuzzy" };

    return { accountId: null, accountName: null, confidence: "unmapped" };
  }

  // ── 6. Ledger balance for an account ──
  // Dr − Cr movements on top of opening balance (optional=false filters adjustments).
  async function getLedgerBalance(accountId: number): Promise<number> {
    const acct = allLedgerAccts.find((a) => a.id === accountId);
    if (!acct) return 0;

    const rawOB = toMoney(acct.openingBalance).toNumber();
    let balance = acct.openingBalanceSide === "Cr" ? -rawOB : rawOB;

    // Ledger voucher entries — no company filter, matches Accounts page behaviour
    const entries = await db
      .select({ debitAmount: voucherEntries.debitAmount, creditAmount: voucherEntries.creditAmount })
      .from(voucherEntries)
      .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
      .where(
        and(eq(voucherEntries.ledgerAccountId, accountId), eq(vouchers.optional, false), isNull(vouchers.deletedAt))
      );

    for (const e of entries) {
      balance = plusMoney(balance, toMoney(e.debitAmount).minus(toMoney(e.creditAmount)));
    }

    // Linked bank accounts — entries stored under bankAccountId, not ledgerAccountId.
    // The Accounts page balance folds these in, so we must too.
    const linkedBanks = await db
      .select({
        id: bankAccounts.id,
        openingBalance: bankAccounts.openingBalance,
        openingBalanceSide: bankAccounts.openingBalanceSide,
      })
      .from(bankAccounts)
      .where(eq(bankAccounts.linkedLedgerId, accountId));

    for (const bank of linkedBanks) {
      const bOB = toMoney(bank.openingBalance).toNumber();
      balance += bank.openingBalanceSide === "Cr" ? -bOB : bOB;

      const bankEntries = await db
        .select({ debitAmount: voucherEntries.debitAmount, creditAmount: voucherEntries.creditAmount })
        .from(voucherEntries)
        .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
        .where(
          and(eq(voucherEntries.bankAccountId, bank.id), eq(vouchers.optional, false), isNull(vouchers.deletedAt))
        );

      for (const e of bankEntries) {
        balance = plusMoney(balance, toMoney(e.debitAmount).minus(toMoney(e.creditAmount)));
      }
    }

    return balance;
  }
  // Include only posted duties credited to the very account used for the
  // agent's FIFO balance. Cash-paid or unrelated duties must not inflate it.
  const baseIds = new Set(baseAgentContainers.map((row) => row.id));
  const linkedById = new Map<number, (typeof baseAgentContainers)[number]>();
  for (const { dutyAccountId, ...row } of linkedPostedDuties) {
    if (
      baseIds.has(row.id) ||
      !row.agent ||
      dutyAccountId === null ||
      resolveAgent(row.agent).accountId !== dutyAccountId
    )
      continue;
    const previous = linkedById.get(row.id);
    linkedById.set(
      row.id,
      previous ? { ...previous, dutyFee: toMoney(previous.dutyFee).plus(toMoney(row.dutyFee)).toFixed(2) } : row
    );
  }
  const allAgentContainers = [...baseAgentContainers, ...linkedById.values()];
  const uniqueAgents = [...new Set(allAgentContainers.map((row) => (row.agent ?? "").trim()).filter(Boolean))];
  return { done: false as const, allAgentContainers, uniqueAgents, resolveAgent, getLedgerBalance, trackingOnlyIds };
}

async function loadRawContainers(cid: number) {
  return await db
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      companyId: containers.companyId,
      numberPlate: containers.numberPlate,
      offloadDate: containers.offloadDate,
      borderDate: containers.borderDate,
      createdAt: containers.createdAt,
      transporter: containers.transporter,
      location: containers.trackingLocation,
      dutyFee: containers.dutyFee,
      agent: containers.agent,
      status: containers.status,
      supplierName: suppliers.legalName,
      supplierCode: suppliers.code,
    })
    .from(containers)
    .leftJoin(suppliers, eq(containers.supplierId, suppliers.id))
    .where(
      and(
        eq(containers.companyId, cid),
        inArray(containers.status, [...OFFLOADED_STATUSES]),
        isNotNull(containers.agent),
        isNotNull(containers.dutyFee),
        sql`${containers.agent} <> ''`,
        sql`CAST(${containers.dutyFee} AS NUMERIC) > 0`
      )
    );
}
