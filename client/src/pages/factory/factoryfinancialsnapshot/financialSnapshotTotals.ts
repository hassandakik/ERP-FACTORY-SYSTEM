import { labelSet } from "@/i18n/labelSet";
// Extracted from ./useFactoryFinancialSnapshotModel.ts: the snapshot card totals and lists, computed from the net position.
import type { PinnedRow } from "./types";
import type { useFactoryFinancialSnapshotData } from "./useFactoryFinancialSnapshotData";
import { factoryBooksText } from "@/i18n/catalog/factory-books";

type SnapshotData = ReturnType<typeof useFactoryFinancialSnapshotData>;
type NetPosition = NonNullable<SnapshotData["netPosition"]>;
type NetPositionAccount = NonNullable<NetPosition["forUs"]>["accounts"][number];
type SidedAccount = NetPositionAccount & { side: "forUs" | "onUs" };

const signedValue = (a: { value: number; side: "forUs" | "onUs" }) => (a.side === "forUs" ? a.value : -a.value);

/** The ledger account a pin points at, or null when it names a line without an account (stock, advances, a supplier). */
function pinnedLedgerId(row: PinnedRow): number | null {
  const match = /^(?:ledger-)?(\d+)$/.exec(row.accountId);
  return match ? Number(match[1]) : null;
}

/** How a net-position line is saved when it is pinned. */
export function pinKey(account: Pick<NetPositionAccount, "id" | "code" | "name">): string {
  return account.id != null ? `ledger-${account.id}` : `line-${account.code}:${account.name}`;
}

const sameName = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();

/**
 * The lines one pin stands for. An account pinned by its number matches only that account, so another party with the
 * same name is never added in; the name is used only for lines that have no account number.
 */
function matchPin(allAccounts: SidedAccount[], pin: PinnedRow): SidedAccount[] {
  const ledgerId = pinnedLedgerId(pin);
  if (ledgerId !== null) return allAccounts.filter((a) => Number(a.id) === ledgerId);
  const exact = allAccounts.filter((a) => pinKey(a) === pin.accountId);
  return exact.length > 0 ? exact : allAccounts.filter((a) => sameName(a.name, pin.accountName));
}

/** The pinned accounts of one card with their signed balances (zero when nothing is outstanding) and net. */
function pinnedGroup(allAccounts: SidedAccount[], pinned: PinnedRow[] | undefined) {
  const list = (pinned ?? [])
    .map((pin) => {
      const lines = matchPin(allAccounts, pin);
      return {
        id: pinnedLedgerId(pin) ?? lines[0]?.id ?? null,
        pinId: pin.accountId,
        name: lines[0]?.name ?? pin.accountName,
        code: lines[0]?.code ?? "",
        signedBalance: lines.reduce((sum, line) => sum + signedValue(line), 0),
      };
    })
    .sort((x, y) => Math.abs(y.signedBalance) - Math.abs(x.signedBalance));
  return { net: list.reduce((sum, a) => sum + a.signedBalance, 0), list };
}

export type PinnedGroup = ReturnType<typeof pinnedGroup>;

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
  return {
    // ── Raw Material Value — from net position "Factory Raw Material Stock" top-level field ──
    rawMaterialValue: netPosition.rawMaterialValue ?? 0,
    // ── Mix Batches on Tables — from net position "Balance on Table" top-level field ──
    mixBatchValue: netPosition.balanceOnTableValue ?? 0,
    ...supplierBalances(netPosition),
    ...customerCredit(netPosition),
    cashBank: pinnedGroup(allAccounts, cashbankPinned),
    freight: pinnedGroup(allAccounts, freightAccountRows),
    agents: pinnedGroup(allAccounts, agentAccounts),
    advances: pinnedGroup(allAccounts, advancePinned),
    allAccounts,
  };
}

const PICKER_LABELS: Record<string, string> = labelSet(
  {
    agent: "factory-books.agent",
    freight: "factory-books.freightEmbassy",
    cashbank: "factory-books.cashBank",
    advance: "factory-books.advance",
  },
  factoryBooksText
);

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
  const pinned = new Set(pinnedRows.flatMap((pin) => matchPin(allAccounts, pin)));
  const search = pickerSearch.trim().toLowerCase();
  return allAccounts
    .filter((a) => !pinned.has(a) && (a.name.toLowerCase().includes(search) || a.code.toLowerCase().includes(search)))
    .slice(0, 80);
}
