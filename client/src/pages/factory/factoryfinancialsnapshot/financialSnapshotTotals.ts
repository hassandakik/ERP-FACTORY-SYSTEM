// Extracted from ./useFactoryFinancialSnapshotModel.ts: the snapshot card totals and lists, computed from the net position.
import type { PinnedRow } from "./types";
import type { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";

type SnapshotData = ReturnType<typeof useFactoryFinancialSnapshotData>;
type NetPosition = NonNullable<SnapshotData["netPosition"]>;
type NetPositionAccount = NonNullable<NetPosition["forUs"]>["accounts"][number];
type SidedAccount = NetPositionAccount & { side: "forUs" | "onUs" };

const signedValue = (a: { value: number; side: "forUs" | "onUs" }) => (a.side === "forUs" ? a.value : -a.value);

/** Ledger ids taken from the "<prefix>-<id>" account ids of pinned rows. */
function pinnedLedgerIds(rows: PinnedRow[]): Set<number> {
  return new Set(
    rows
      .map((a) => {
        const parts = a.accountId.split("-");
        return parseInt(parts[parts.length - 1] || "0");
      })
      .filter(Boolean)
  );
}

/** Net-position accounts that match the pinned rows by name or ledger id. */
function matchPinned(allAccounts: SidedAccount[], rows: PinnedRow[]): SidedAccount[] {
  const ids = pinnedLedgerIds(rows);
  const names = new Set(rows.map((a) => a.accountName.toLowerCase().trim()));
  return allAccounts.filter((a) => names.has(a.name.toLowerCase().trim()) || ids.has(Number(a.id)));
}

function ledgerList(items: SidedAccount[]) {
  return items
    .map((a) => ({
      id: a.id as number,
      compositeId: `ledger-${a.id}`,
      name: a.name,
      code: a.code,
      signedBalance: signedValue(a),
    }))
    .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));
}

/** Matched items, their signed net and the card list (empty when nothing is pinned). */
function pinnedGroup(allAccounts: SidedAccount[], pinned: PinnedRow[] | undefined) {
  if (!pinned || pinned.length === 0) return { items: [], net: 0, list: [] };
  const items = matchPinned(allAccounts, pinned);
  const net = items.reduce((sum, a) => sum + signedValue(a), 0);
  return { items, net, list: ledgerList(items) };
}

// ── Supplier Balances (auto: all suppliers from net position) ──
function supplierBalances(netPosition: NetPosition) {
  const supplierAccounts = (netPosition.onUs?.accounts || []).filter((a) => a.category === "Supplier");
  const overpaidSupplierAccounts = (netPosition.forUs?.accounts || []).filter(
    (a) => a.category === "Supplier Overpayments"
  );
  const supplierNet = netPosition.supplierLiabilities ?? 0;
  const supplierList = [
    ...supplierAccounts.map((a) => ({ name: a.name, value: a.value, breakdown: a.breakdown, overpaid: false })),
    ...overpaidSupplierAccounts.map((a) => ({
      name: a.name,
      value: -a.value,
      breakdown: a.breakdown,
      overpaid: true,
    })),
  ].sort((x, y) => Math.abs(y.value) - Math.abs(x.value));
  return { supplierNet, supplierCount: supplierList.length, supplierList };
}

// ── Customer Credit (auto: all Dr customers from net position) ──
function customerCredit(netPosition: NetPosition) {
  const customerAccounts = (netPosition.forUs?.accounts || []).filter((a) => a.category === "Customer");
  const customerNet = customerAccounts.reduce((sum, a) => sum + a.value, 0);
  const customerList = customerAccounts
    .map((a) => ({ name: a.name, value: a.value }))
    .sort((x, y) => y.value - x.value);
  return { customerNet, customerCount: customerList.length, customerList };
}

export function computeSnapshotTotals({
  netPosition,
  agentAccounts,
  freightAccountRows,
  cashbankPinned,
  advancePinned,
}: Pick<SnapshotData, "agentAccounts" | "freightAccountRows" | "cashbankPinned" | "advancePinned"> & {
  netPosition: NetPosition;
}) {
  const allAccounts: SidedAccount[] = [
    ...(netPosition.forUs?.accounts || []).map((a) => ({ ...a, side: "forUs" as const })),
    ...(netPosition.onUs?.accounts || []).map((a) => ({ ...a, side: "onUs" as const })),
  ];
  // ── Agent Accounts ──
  const agents = pinnedGroup(allAccounts, agentAccounts);
  // ── Freight Accounts ──
  const freight = pinnedGroup(allAccounts, freightAccountRows);
  // ── Cash & Bank (manual pinned) ──
  const cashBank = pinnedGroup(allAccounts, cashbankPinned);
  // ── Worker Advances (pinned) ──
  const advanceData = pinnedGroup(allAccounts, advancePinned);

  return {
    // ── Raw Material Value — from net position "Factory Raw Material Stock" top-level field ──
    rawMaterialValue: netPosition.rawMaterialValue ?? 0,
    // ── Mix Batches on Tables — from net position "Balance on Table" top-level field ──
    mixBatchValue: netPosition.balanceOnTableValue ?? 0,
    ...supplierBalances(netPosition),
    ...customerCredit(netPosition),
    cashBankTotal: cashBank.net,
    cashBankCount: cashBank.items.length,
    cashBankList: cashBank.list,
    freightNet: freight.net,
    freightCount: freight.items.length,
    freightList: freight.list,
    agentNet: agents.net,
    agentCount: agents.items.length,
    agentList: agents.list,
    advanceNet: advanceData.net,
    advanceCount: advanceData.items.length,
    advanceList: advanceData.list,
    allAccounts,
  };
}

const PICKER_LABELS: Record<string, string> = {
  agent: "Agent",
  freight: "Freight / Embassy",
  cashbank: "Cash & Bank",
  advance: "Advance",
};

/** The card the account picker is open for, its label and the accounts already pinned there. */
export function pickerCard(
  pickerFor: SnapshotData["pickerFor"],
  pinned: Pick<SnapshotData, "agentAccounts" | "freightAccountRows" | "cashbankPinned" | "advancePinned">
): { cardLabel: string; pinnedRows: PinnedRow[] } {
  const rowsByCard: Record<string, PinnedRow[] | undefined> = {
    agent: pinned.agentAccounts,
    freight: pinned.freightAccountRows,
    cashbank: pinned.cashbankPinned,
    advance: pinned.advancePinned,
  };
  const key = pickerFor ?? "";
  if (!Object.prototype.hasOwnProperty.call(PICKER_LABELS, key)) return { cardLabel: "", pinnedRows: [] };
  return { cardLabel: PICKER_LABELS[key], pinnedRows: rowsByCard[key] || [] };
}

/** Up to 80 unpinned accounts matching the picker search by name or code. */
export function pickerCandidates(allAccounts: SidedAccount[], pinnedRows: PinnedRow[], pickerSearch: string) {
  const pickerSelectedIds = new Set(pinnedRows.map((a) => a.accountId));
  return allAccounts
    .filter((a) => {
      const compositeId = `ledger-${a.id}`;
      if (pickerSelectedIds.has(compositeId)) return false;
      if (!pickerSearch.trim()) return true;
      return (
        a.name.toLowerCase().includes(pickerSearch.toLowerCase()) ||
        (a.code || "").toLowerCase().includes(pickerSearch.toLowerCase())
      );
    })
    .slice(0, 80);
}
