import { isAccountMigrationClearingAccount } from "./lib/systemOnlyLedgerAccounts";
import { isExcludedFromCompany12ManagementReports } from "./lib/payrollOverpaymentReporting";
import { classifyAccountType } from "./services/accounting/account/accountClassification";
import {
  PERPETUAL_STOCK_ACCOUNT_CODES,
  excludedBalanceSheetTypes,
  fixedAssetNamePatterns,
  stockInventoryPatterns,
  stockInventoryCodes,
  type AccountLike,
} from "./netPositionHelperModel";
export function createNetPositionExclusionFilter(
  includeSupplierMigrationClearing: boolean,
  includeSupplierTypeAccounts: boolean,
  additionalExcludedCodes: Set<string>,
  ledgerStockAccounts: boolean
) {
  return (acc: AccountLike): boolean => {
    const type = buildType(acc);
    if (excludedByAccountingPolicy(acc, type, includeSupplierMigrationClearing)) return true;
    if (!includeSupplierTypeAccounts && type === "supplier") return true;
    if (additionalExcludedCodes.has((acc.code || "").trim().toUpperCase())) return true;
    return excludedAssetOrRent(acc, type, ledgerStockAccounts);
  };
}

function buildType(acc: AccountLike) {
  return (acc.accountType || "").trim().toLowerCase();
}
function excludedByAccountingPolicy(acc: AccountLike, type: string, includeSupplierMigrationClearing: boolean) {
  // Management Net Position only: exclude the specific company-12 October
  // payroll-overpayment receivable. The underlying posted GL remains intact.
  if (acc.companyId != null && isExcludedFromCompany12ManagementReports(acc.companyId, acc)) return true;
  if (isAccountMigrationClearingAccount({ ...acc, name: acc.classificationName ?? acc.name })) return true;
  if (classifyAccountType(acc.accountType, acc.subType) === "equity") return true;

  if (excludedBalanceSheetTypes.has(type) && !allowClearing(acc, type, includeSupplierMigrationClearing)) return true;
  if (acc.code === "PRODUCTION_ADJUSTMENT" || acc.code === "CONSUMPTION_EXPENSE") return true;
  return false;
}

function allowClearing(acc: AccountLike, type: string, includeSupplierMigrationClearing: boolean) {
  const counterparty = /^SUP-CUTOVER-([1-9][0-9]*)$/.exec(acc.code ?? "")?.[1];
  const isSupplierMigrationClearing =
    type === "intercompany" && counterparty && (acc.classificationName ?? acc.name) === `Supplier migration clearing — company #${counterparty}`;
  return includeSupplierMigrationClearing && isSupplierMigrationClearing;
}
function excludedAssetOrRent(acc: AccountLike, type: string, ledgerStockAccounts: boolean) {
  // Deferred Rent Revenue is an internal accrual account; it offsets Rent Income
  // when rent is prepaid and should not appear as a net-position liability.
  if (/^DEF-RENT-REV(?:-|$)/.test((acc.code || "").toUpperCase())) return true;
  if ((acc.classificationName ?? acc.name ?? "").toLowerCase() === "deferred rent revenue") return true;

  return excludedAsset(acc, type, ledgerStockAccounts);
}
function excludedAsset(acc: AccountLike, type: string, ledgerStockAccounts: boolean) {
  const nameLower = (acc.classificationName ?? acc.name ?? "").toLowerCase();
  const codeLower = assetCode(acc);

  if (classifyAccountType(acc.accountType, acc.subType) === "asset") {
    if (ledgerStockAccounts && PERPETUAL_STOCK_ACCOUNT_CODES.has((acc.code || "").trim().toUpperCase())) return false;
    if (stockInventoryPatterns.some((p) => nameLower.includes(p))) return true;
    if (stockInventoryCodes.some((c) => codeLower === c.toLowerCase() || codeLower.startsWith(c.toLowerCase() + "_")))
      return true;
    // Fixed-asset name patterns (vehicles, land, luxury goods, etc.) are only applied
    // to accounts explicitly typed as "Fixed Asset". Regular Asset / Current Asset
    // accounts (e.g. "Security Deposits Paid") are current assets and must appear in
    // the net position.
    if (type === "fixed asset" && fixedAssetNamePatterns.some((p) => nameLower.includes(p))) return true;
  }

  return false;
}
function assetCode(acc: AccountLike) {
  return (acc.code || "").toLowerCase();
}
