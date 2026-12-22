// Extracted from ./goldenCoastResidualEquityProjection.ts
import { getAccountNetBalance, round2, type AccountBalance } from "../../netPositionHelper";
import type { separateGoldenCoastSalesCash } from "./separateGoldenCoastSalesCash";
import {
  numberValue,
  type NetProfitResponse,
  type LedgerRow,
  type DisplayAccount,
} from "./separateGoldenCoastSalesCash";

const ASSET_TYPES = new Set(["Asset", "Current Asset", "Fixed Asset", "Bank", "Cash"]);

const LIABILITY_TYPES = new Set(["Liability", "Loan", "Loans", "Duty Agent", "Transporter Agent"]);

const INTERNAL_SP_SUBTYPES = new Set([
  "sp_stock",
  "sp_otw_clearing",
  "sp_cost_clearing",
  "sp_pay_deduction_clearing",
  "sp_opnbal",
  // This is a debit-side control account for an approved profit correction,
  // not cash, sale proceeds, stock or a collectible balance-sheet asset.
  "sp_profit_correction_suspense",
]);

function accountBalance(accountId: number, balances: Map<number, AccountBalance>): AccountBalance {
  return balances.get(accountId) ?? { debit: 0, credit: 0 };
}

/**
 * Canonical Golden Coast partner capital is economically credit-normal.
 * Historical cutover rows may store the opening side as Dr, so the opening
 * magnitude is treated as the positive capital claim and subsequent ledger
 * credits increase that claim while debits reduce it.
 */
export function goldenCoastPartnerClaim(account: LedgerRow, balances: Map<number, AccountBalance>): number {
  const movement = accountBalance(account.id, balances);
  const openingClaim = Math.abs(numberValue(account.openingBalance));
  return round2(openingClaim + movement.credit - movement.debit);
}

function displayCategory(account: LedgerRow, side: "asset" | "liability"): string {
  if (account.subType === "sp_hadi_intercompany") return "HADI Intercompany";
  if (account.subType === "sp_goods_otw") return "Stock OTW";
  if (account.subType === "sp_prepaid" || account.subType === "sp_prepaid_expenses") return "Prepaid";
  return account.accountType || (side === "asset" ? "Asset" : "Liability");
}

function isCustomerNetPositionAccount(account: LedgerRow): boolean {
  return (
    account.accountType === "Customer" ||
    account.subType === "Accounts Receivable" ||
    (account.code || "").toUpperCase().startsWith("CUST-") ||
    (account.name || "").toLowerCase().includes("customer account")
  );
}

function currentTranslatedLedgerAccountIds(body: NetProfitResponse): number[] {
  const raw = body.currencyRevaluation?.currentTranslatedLedgerAccountIds;
  if (!Array.isArray(raw)) return [];
  return raw.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0);
}

export function projectGoldenCoastPartnerEquity({
  forUsAccounts,
  onUsAccounts,
  body,
  roles,
  accountBalances,
  onUsTotal,
  forUsTotal,
  gcSalesCashPayable,
  gcSalesCashNetPositionValue,
}: Pick<
  Extract<ReturnType<typeof separateGoldenCoastSalesCash>, { done: false }>,
  | "forUsAccounts"
  | "onUsAccounts"
  | "body"
  | "roles"
  | "accountBalances"
  | "onUsTotal"
  | "forUsTotal"
  | "gcSalesCashPayable"
  | "gcSalesCashNetPositionValue"
>) {
  const existingIds = new Set<number>(
    [...forUsAccounts, ...onUsAccounts]
      .map((account) => Number(account.id ?? 0))
      .filter((id) => Number.isInteger(id) && id > 0)
  );
  collectAccountIds(body, existingIds, roles);

  // The generic Supplier Partner dashboard intentionally uses a narrow account
  // set. Golden Coast adds the remaining display balance-sheet accounts such as
  // OTW, prepaid and genuine liabilities. Customers stay excluded from this Net
  // Position view. HADI Intercompany is also excluded because GC Sales Cash is
  // its Net Position cash presentation; showing both would double-count proceeds.
  const projectAccount = (account: (typeof roles.active)[number]) => {
    if (existingIds.has(account.id)) return;
    const isInternalEntry = () => INTERNAL_SP_SUBTYPES.has(account.subType || "");
    if (isInternalEntry()) return;
    if (account.subType === "sp_goods_otw") return; // displayed once above from ledger
    const matchesFreshStart = () => account.id === roles.fresh.id || account.id === roles.hassan.id;
    if (matchesFreshStart()) return;
    if (account.subType === "sp_hadi_intercompany") return;
    if (isCustomerNetPositionAccount(account)) return;

    const { isAsset, isLiability } = classifyAccount(account);
    if (!isAsset && !isLiability) return;

    const net = round2(getAccountNetBalance(account, accountBalances));
    if (Math.abs(net) < 0.005) return;

    if (isLiability) {
      const applyNegativeBalance = () => {
        if (net < 0) {
          const value = round2(Math.abs(net));
          onUsTotal = round2(onUsTotal + value);
          addLiability(onUsAccounts, account, value);
        } else {
          const value = round2(net);
          forUsTotal = round2(forUsTotal + value);
          addAsset(forUsAccounts, account, value);
        }
      };
      applyNegativeBalance();
      existingIds.add(account.id);
      return;
    }

    const applyPositiveBalance = () => {
      if (net > 0) {
        const value = round2(net);
        forUsTotal = round2(forUsTotal + value);
        forUsAccounts.push({
          id: account.id,
          name: account.name,
          code: account.code || "",
          value,
          category: displayCategory(account, "asset"),
        });
      } else if (normalizeAccountCode(account)) {
        // Inventory is a contra-asset, not an outside party we owe.
        // Offset the existing computed stock figure so the current net position
        // remains identical while What We Owe contains only genuine liabilities.
        forUsTotal = round2(forUsTotal + net);
        adjustStockLine(forUsAccounts, net, account);
      } else {
        const value = round2(Math.abs(net));
        onUsTotal = round2(onUsTotal + value);
        onUsAccounts.push({
          id: account.id,
          name: account.name,
          code: account.code || "",
          value,
          category: `${displayCategory(account, "liability")} Overdraft`,
        });
      }
    };
    applyPositiveBalance();
    existingIds.add(account.id);
  };
  for (const account of roles.active) projectAccount(account);

  const addOurShare = () => {
    forUsTotal = round2(forUsTotal);
    onUsTotal = round2(onUsTotal);
    const netPosition = round2(forUsTotal - onUsTotal);

    const freshStartLedgerClaim = goldenCoastPartnerClaim(roles.fresh, accountBalances);
    const hassanClaim = goldenCoastPartnerClaim(roles.hassan, accountBalances);
    const freshStartResidual = round2(netPosition - hassanClaim);
    const partnerCapitalTotal = round2(freshStartResidual + hassanClaim);

    const equityAccounts = calculateEquity(roles, freshStartResidual, hassanClaim);

    const equity = {
      ...(body.equity || {}),
      total: netPosition,
      accounts: equityAccounts,
      includedInNetPosition: false,
      balanceSheetIdentity: "assets_minus_liabilities_equals_equity",
      residualFormula: "net_position_minus_hassan",
      freshStartResidual,
      freshStartClaim: freshStartResidual,
      freshStartLedgerClaim,
      freshStartTotalEntitlement: freshStartResidual,
      hassanClaim,
      partnerCapitalTotal,
      unclosedEarnings: 0,
      currencyTranslationAdjustment: 0,
      gcSalesCashPayable,
      gcSalesCashNetPositionValue,
      legacyOpeningPayableReclassification: 0,
    };
    return { netPosition, equity, onUsTotal, forUsTotal };
  };
  return addOurShare();
}

function calculateEquity(
  roles: { active: LedgerRow[]; fresh: LedgerRow; hassan: LedgerRow; gcSalesCash: LedgerRow | null },
  freshStartResidual: number,
  hassanClaim: number
) {
  const equityAccounts: DisplayAccount[] = [
    {
      id: roles.fresh.id,
      name: roles.fresh.name,
      code: roles.fresh.code || "",
      value: round2(Math.abs(freshStartResidual)),
      category: "Partner Capital / Equity",
      balanceSide: freshStartResidual >= 0 ? "Cr" : "Dr",
    },
    {
      id: roles.hassan.id,
      name: roles.hassan.name,
      code: roles.hassan.code || "",
      value: round2(Math.abs(hassanClaim)),
      category: "Partner Capital / Equity",
      balanceSide: hassanClaim >= 0 ? "Cr" : "Dr",
    },
  ];
  return equityAccounts;
}

function adjustStockLine(forUsAccounts: DisplayAccount[], net: number, account: LedgerRow) {
  const stockLine = forUsAccounts.find((line) => line.code === "COMPUTED" && line.category === "Inventory");
  if (stockLine) stockLine.value = round2(stockLine.value + net);
  else {
    forUsAccounts.push({
      id: account.id,
      name: account.name,
      code: account.code || "",
      value: net,
      category: "Inventory",
    });
  }
}

function normalizeAccountCode(account: LedgerRow) {
  return (
    (account.code || "").trim().toUpperCase() === "INVENTORY" ||
    (account.name || "").trim().toLowerCase() === "inventory"
  );
}

function addAsset(forUsAccounts: DisplayAccount[], account: LedgerRow, value: number) {
  forUsAccounts.push({
    id: account.id,
    name: account.name,
    code: account.code || "",
    value,
    category: `${displayCategory(account, "asset")} Deposit`,
  });
}

function addLiability(onUsAccounts: DisplayAccount[], account: LedgerRow, value: number) {
  onUsAccounts.push({
    id: account.id,
    name: account.name,
    code: account.code || "",
    value,
    category: displayCategory(account, "liability"),
  });
}

function classifyAccount(account: LedgerRow) {
  const isAsset = ASSET_TYPES.has(account.accountType || "");
  const isLiability = LIABILITY_TYPES.has(account.accountType || "");
  return { isAsset, isLiability };
}

function collectAccountIds(
  body: NetProfitResponse,
  existingIds: Set<number>,
  roles: { active: LedgerRow[]; fresh: LedgerRow; hassan: LedgerRow; gcSalesCash: LedgerRow | null }
) {
  for (const accountId of currentTranslatedLedgerAccountIds(body)) existingIds.add(accountId);
  if (roles.gcSalesCash) existingIds.add(roles.gcSalesCash.id);
}
