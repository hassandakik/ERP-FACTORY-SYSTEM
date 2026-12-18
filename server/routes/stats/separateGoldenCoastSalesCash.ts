// Extracted from ./goldenCoastResidualEquityProjection.ts
import { getAccountNetBalance, round2, type AccountBalance, type AccountLike } from "../../netPositionHelper";

export type LedgerRow = AccountLike & {
  subType?: string | null;
  active?: boolean | null;
  deletedAt?: unknown;
};

export type DisplayAccount = {
  id?: number;
  name: string;
  code?: string;
  value: number;
  category?: string;
  balanceSide?: "Dr" | "Cr";
  currencyRevalued?: boolean;
  translationDifference?: unknown;
};

export type NetProfitSection = {
  accounts?: unknown;
  total?: unknown;
  breakdown?: unknown;
  [key: string]: unknown;
};

export type NetProfitResponse = {
  [key: string]: unknown;
  forUs?: NetProfitSection;
  onUs?: NetProfitSection;
  forUsTotal?: unknown;
  onUsTotal?: unknown;
  equity?: Record<string, unknown>;
  netPositionBreakdown?: Record<string, unknown>;
  currencyRevaluation?: Record<string, unknown>;
};

export function numberValue(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function currentCreditNormalPayable(account: LedgerRow | null, balances: Map<number, AccountBalance>): number {
  if (!account) return 0;
  return round2(Math.max(0, -getAccountNetBalance(account, balances)));
}

function removeAccountById(
  accounts: DisplayAccount[],
  accountId: number
): { accounts: DisplayAccount[]; removed: number } {
  let removed = 0;
  const kept = accounts.filter((account) => {
    if (Number(account.id ?? 0) !== accountId) return true;
    removed = round2(removed + numberValue(account.value));
    return false;
  });
  return { accounts: kept, removed };
}

export function goldenCoastRoles(accounts: LedgerRow[]) {
  const active = accounts.filter((account) => account.active !== false && account.deletedAt == null);
  const fresh = active.find((account) => account.subType === "gc_partner_capital") ?? null;
  const hassan = active.find((account) => account.subType === "gc_owner_capital") ?? null;
  if (!fresh || !hassan) return null;

  const payableCandidates = active.filter((account) => account.subType === "sp_payable");
  const gcSalesCash =
    payableCandidates.find((account) => /gc\s*sales\s*cash/i.test(account.name || "")) ??
    (payableCandidates.length === 1 ? payableCandidates[0] : null);

  return { active, fresh, hassan, gcSalesCash };
}

export function separateGoldenCoastSalesCash(input: {
  body: NetProfitResponse;
  companyAccounts: LedgerRow[];
  accountBalances: Map<number, AccountBalance>;
}) {
  const { body, companyAccounts, accountBalances } = input;
  if (!body || typeof body !== "object" || !body.forUs || !body.onUs)
    return { done: true as const, value: body satisfies NetProfitResponse };

  const roles = goldenCoastRoles(companyAccounts);
  if (!roles) return { done: true as const, value: body satisfies NetProfitResponse };

  let { forUsAccounts, onUsAccounts, forUsTotal } = copyPositionAccounts(body.forUs, body.onUs, body.forUsTotal);
  let onUsTotal = numberValue(body.onUs.total ?? body.onUsTotal);

  let gcSalesCashNetPositionValue = 0;
  const gcSalesCashPayable = currentCreditNormalPayable(roles.gcSalesCash, accountBalances);

  // Net Position-only presentation: remove GC Sales Cash from whichever generic
  // side supplied it, then show the signed inverse of its ledger net under Cash.
  // A normal credit payable therefore appears as a positive debit-side asset.
  if (roles.gcSalesCash) {
    const removedAsset = removeAccountById(forUsAccounts, roles.gcSalesCash.id);
    const removedLiability = removeAccountById(onUsAccounts, roles.gcSalesCash.id);
    forUsAccounts = removedAsset.accounts;
    onUsAccounts = removedLiability.accounts;
    forUsTotal = round2(forUsTotal - removedAsset.removed);
    onUsTotal = round2(onUsTotal - removedLiability.removed);

    gcSalesCashNetPositionValue = round2(-getAccountNetBalance(roles.gcSalesCash, accountBalances));
    if (Math.abs(gcSalesCashNetPositionValue) >= 0.005) {
      forUsTotal = round2(forUsTotal + gcSalesCashNetPositionValue);
      forUsAccounts.push({
        id: roles.gcSalesCash.id,
        name: roles.gcSalesCash.name,
        code: roles.gcSalesCash.code || "",
        value: gcSalesCashNetPositionValue,
        category: "Cash",
      });
    }
  }
  // If the generic response already supplied HADI Intercompany, remove it from
  // this presentation before adding any missing Golden Coast accounts.
  const processRolesactive = () => {
    for (const account of roles.active) {
      if (account.subType !== "sp_hadi_intercompany") continue;
      const removedAsset = removeAccountById(forUsAccounts, account.id);
      const removedLiability = removeAccountById(onUsAccounts, account.id);
      forUsAccounts = removedAsset.accounts;
      onUsAccounts = removedLiability.accounts;
      forUsTotal = round2(forUsTotal - removedAsset.removed);
      onUsTotal = round2(onUsTotal - removedLiability.removed);
    }
  };
  processRolesactive();

  // Exclude the profit-correction suspense counterpart from GC Net Position
  // entirely, not just from visible rows. It is a reconciliation control
  // ledger used to balance the month-close journal, not an additional asset.
  // If the generic projection included the account, reverse its contribution
  // here; otherwise INTERNAL_SP_SUBTYPES prevents it being added below.
  // Neither the actual journal nor either partner's posted split is changed.
  for (const account of roles.active) {
    if (account.subType !== "sp_profit_correction_suspense") continue;
    const asset = removeAccountById(forUsAccounts, account.id);
    const liability = removeAccountById(onUsAccounts, account.id);
    forUsAccounts = asset.accounts;
    onUsAccounts = liability.accounts;
    forUsTotal = round2(forUsTotal - asset.removed);
    onUsTotal = round2(onUsTotal - liability.removed);
  }
  // Fresh Start inventory in transit is a GC asset, like GC Sales Cash on the
  // "What We Have" side of Net Position. Rebase from the canonical Goods OTW
  // ledger instead of blindly adding a second row if the base report included
  // the account already. Goods OTW Clearing is an internal balance-sheet
  // counterpart and MUST remain excluded from this partner-equity presentation.
  // As goods are offloaded, their debit leaves Goods OTW and moves to Stock;
  // showing both the old and new value would overstate Fresh Start's residual.
  const updateForUsAccounts = () => {
    for (const account of roles.active) {
      if (account.subType !== "sp_goods_otw") continue;
      const oldAsset = removeAccountById(forUsAccounts, account.id);
      const oldLiability = removeAccountById(onUsAccounts, account.id);
      forUsAccounts = oldAsset.accounts;
      onUsAccounts = oldLiability.accounts;
      forUsTotal = round2(forUsTotal - oldAsset.removed);
      onUsTotal = round2(onUsTotal - oldLiability.removed);

      const amount = round2(getAccountNetBalance(account, accountBalances));
      if (amount >= 0.005) {
        forUsAccounts.push({
          id: account.id,
          name: "Goods OTW",
          code: account.code || "",
          value: amount,
          category: "Goods OTW",
        });
        forUsTotal = round2(forUsTotal + amount);
      } else if (amount <= -0.005) {
        // A credit/negative OTW balance is not an asset. Represent its adverse
        // effect once on the owe side rather than inflating Fresh Start equity.
        const deficit = round2(-amount);
        onUsAccounts.push({
          id: account.id,
          name: "Goods OTW",
          code: account.code || "",
          value: deficit,
          category: "Goods OTW Adjustment",
        });
        onUsTotal = round2(onUsTotal + deficit);
      }
    }
  };
  updateForUsAccounts();
  return {
    done: false as const,
    body,
    accountBalances,
    roles,
    forUsAccounts,
    onUsAccounts,
    forUsTotal,
    onUsTotal,
    gcSalesCashNetPositionValue,
    gcSalesCashPayable,
  };
}

function copyPositionAccounts(assets: NetProfitSection, liabilities: NetProfitSection, fallbackTotal: unknown) {
  const forUsAccounts: DisplayAccount[] = Array.isArray(assets.accounts)
    ? assets.accounts.map((account: DisplayAccount) => ({ ...account }))
    : [];
  const onUsAccounts: DisplayAccount[] = Array.isArray(liabilities.accounts)
    ? liabilities.accounts.map((account: DisplayAccount) => ({ ...account }))
    : [];
  const forUsTotal = numberValue(assets.total ?? fallbackTotal);
  return { forUsAccounts, onUsAccounts, forUsTotal };
}
