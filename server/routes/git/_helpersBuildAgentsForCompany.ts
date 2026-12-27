// Extracted from ./_helpers.ts to keep that module under the source-size cap.
import type { RawContainerRow } from "../../lib/gitHelpers";
import { toMoney } from "../../lib/money";
import {
  OFFLOADED_STATUSES,
  fifoAllocate,
  type AllocStatus,
  type AllocatedRow,
  type ContainerRow,
  type PreviewRow,
  type WarningCode,
} from "../../services/git/fifoAllocate";
import { loadAgentDutyContainers } from "../../services/git/loadAgentDutyContainers";

// ─── Per-company FIFO summary builder ────────────────────────────────────────
// Runs all steps (container fetch → mapping resolution → FIFO allocation)
// for a single company. Called once per company in both single and all-companies
// modes so the logic is never duplicated.
// Read-only: no DB mutations of any kind.

export async function buildAgentsForCompany(cid: number, activeRows?: RawContainerRow[]) {
  const agentDutyContainersResult = await loadAgentDutyContainers(cid, activeRows);
  if (agentDutyContainersResult.done) return agentDutyContainersResult.value;
  const { allAgentContainers, uniqueAgents, resolveAgent, getLedgerBalance, trackingOnlyIds } =
    agentDutyContainersResult;

  // ── 7. Build per-agent summaries ──
  return Promise.all(
    uniqueAgents.map(async (agentName) => {
      const resolution = resolveAgent(agentName);

      const agentContainers: ContainerRow[] = allAgentContainers
        .filter((r) => r.agent?.trim() === agentName)
        .map((r) => ({
          id: r.id,
          containerNumber: r.containerNumber,
          companyId: r.companyId,
          numberPlate: r.numberPlate ?? null,
          offloadDate: r.offloadDate ?? null,
          borderDate: r.borderDate ?? null,
          createdAt: r.createdAt,
          transporter: r.transporter ?? null,
          location: r.location ?? null,
          dutyFee: toMoney(r.dutyFee).toNumber(),
          status: r.status,
          supplierName: r.supplierName ?? null,
          supplierCode: r.supplierCode ?? null,
        }));

      const offloadedContainers = agentContainers.filter((r) => OFFLOADED_STATUSES.has(r.status));
      const activeContainers = agentContainers.filter((r) => !OFFLOADED_STATUSES.has(r.status));

      const containerDutyTotal = agentContainers.reduce((s, r) => s + r.dutyFee, 0);
      const offloadedDutyTotal = offloadedContainers.reduce((s, r) => s + r.dutyFee, 0);

      let ledgerBalance: number | null = null;
      if (resolution.accountId !== null) {
        ledgerBalance = await getLedgerBalance(resolution.accountId);
      }

      const warnings: WarningCode[] = [];
      if (resolution.confidence === "fuzzy") warnings.push("fuzzy_match");
      if (resolution.confidence === "unmapped") warnings.push("no_account_linked");

      let clearedRows: AllocatedRow[] = [];
      let partialRows: AllocatedRow[] = [];
      let openRows: AllocatedRow[] = [];
      let clearedByPayments = 0;
      let openBalance: number | null = null;

      if (ledgerBalance !== null) {
        // outstanding = how much we currently owe the agent.
        // A negative ledger balance is a Cr-heavy (liability) account — standard AP
        // convention: the company owes the agent that amount.
        // A positive ledger balance means Dr-heavy — same "we owe them" interpretation
        // when duty charges are posted as Debit entries.
        // In both cases |ledgerBalance| is the net outstanding amount.
        const outstanding = Math.abs(ledgerBalance);

        if (outstanding === 0) {
          // Fully settled — zero balance means every duty dollar has been paid.
          warnings.push("no_open_balance");
          clearedRows = offloadedContainers.map((r) => ({
            ...r,
            clearedAmount: r.dutyFee,
            remainingAmount: 0,
            allocationStatus: "Cleared" as AllocStatus,
          }));
          clearedByPayments = offloadedDutyTotal;
          openBalance = 0;
        } else if (outstanding > offloadedDutyTotal) {
          // Outstanding exceeds all offloaded duty — there may be extra charges not yet
          // matched to containers, or no containers have been offloaded yet.
          warnings.push("ledger_exceeds_containers");
          openRows = offloadedContainers.map((r) => ({
            ...r,
            clearedAmount: 0,
            remainingAmount: r.dutyFee,
            allocationStatus: "Open" as AllocStatus,
          }));
          clearedByPayments = 0;
          openBalance = outstanding;
        } else {
          // Partial payment — FIFO: oldest containers are cleared first.
          const result = fifoAllocate(offloadedContainers, outstanding);
          clearedRows = result.clearedRows;
          partialRows = result.partialRows;
          openRows = result.openRows;
          clearedByPayments =
            clearedRows.reduce((s, r) => s + r.clearedAmount, 0) + partialRows.reduce((s, r) => s + r.clearedAmount, 0);
          openBalance = outstanding;

          const openSum =
            openRows.reduce((s, r) => s + r.remainingAmount, 0) +
            partialRows.reduce((s, r) => s + r.remainingAmount, 0);
          if (Math.abs(openSum - outstanding) > 0.01) {
            warnings.push("allocation_gap");
          }
        }
      }

      // In Transit is a truck-assigned view. Exclude empty plates and dash
      // placeholders without changing the source rows or the duty ledger.
      const activePreviewRows: PreviewRow[] = activeContainers
        .filter((r) => Boolean(r.numberPlate?.replace(/[\s–—-]/g, "")))
        .map((r) => ({
          ...(trackingOnlyIds.has(r.id) ? { trackingOnly: true } : {}),
          id: r.id,
          containerNumber: r.containerNumber,
          companyId: r.companyId,
          numberPlate: r.numberPlate,
          borderDate: r.borderDate,
          transporter: r.transporter,
          location: r.location,
          dutyFee: r.dutyFee,
          supplierName: r.supplierName,
          supplierCode: r.supplierCode,
          status: r.status,
        }));

      return {
        agentName,
        ledgerAccountId: resolution.accountId,
        ledgerAccountName: resolution.accountName,
        matchConfidence: resolution.confidence,
        ledgerBalance,
        containerDutyTotal,
        offloadedDutyTotal,
        clearedByPayments,
        openBalance,
        warnings,
        clearedRows,
        partialRows,
        openRows,
        activePreviewRows,
      };
    })
  );
}
