import type { Request } from "express";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";
export function walletAndLayoutAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // FX activation, conversion and reversal belong to Accounts. Reading the
  // wallet for Pay From and posting a USD-beneficiary settlement or EUR funding are also
  // available to users permitted on Vouchers > Payment, not every FX write.
  if (hasPrefix(path, "/fx-agent-wallets")) {
    if (
      (req.method === "GET" && path === "/fx-agent-wallets") ||
      (req.method === "POST" && /^\/fx-agent-wallets\/\d+\/(?:settle|fund-eur)$/.test(path))
    ) {
      return anyOf(requirement("factory/accounts"), requirement("factory/vouchers", ["hide_tab_vouchers_payment"]));
    }
    return requirement("factory/accounts");
  }
  if (hasPrefix(path, "/net-position")) {
    return requirement("factory/net-position-details");
  }
  // The presentation-only account layout is edited on Account Groups (Display
  // Account Groups). The Accounts list and Net Position Details only read it
  // to order their rows; saving it needs the Account Groups page.
  if (path === "/account-display-layout") {
    if (isWrite(req)) return requirement("factory/account-groups");
    return anyOf(
      requirement("factory/account-groups"),
      requirement("factory/accounts", ["hide_tab_accounts_view"]),
      requirement("factory/net-position-details")
    );
  }
  return null;
}
export function costCenterAccess(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Cost Centers has three distinct data owners. A Voucher-only user may
  // inspect voucher-backed allocations but NOT independent Factory Daybook
  // expenses; Daybook-only access cannot inspect arbitrary voucher sources.
  // The Finance workspace (Cost Centers or Accounts) can inspect both.
  const costCenterPath = path.toLowerCase();
  if (hasPrefix(costCenterPath, "/cost-centers")) {
    const finance = anyOf(requirement("factory/cost-centers"), requirement("factory/accounts"));
    // hasPrefix() appends the separator itself; these prefixes must not end in "/".
    const isVoucherSource =
      hasPrefix(costCenterPath, "/cost-centers/voucher") ||
      hasPrefix(costCenterPath, "/cost-centers/allocations/voucher_entry");
    if (isVoucherSource) {
      return anyOf(
        requirement("factory/cost-centers"),
        requirement("factory/accounts"),
        requirement("factory/vouchers")
      );
    }
    if (hasPrefix(costCenterPath, "/cost-centers/allocations/factory_daybook")) {
      return anyOf(
        requirement("factory/cost-centers"),
        requirement("factory/accounts"),
        requirement("factory/daybook")
      );
    }
    // Cost-center names are used by the authorized Voucher and Daybook
    // pickers. A catalog GET contains no per-source expense amounts.
    if (req.method.toUpperCase() === "GET" && costCenterPath === "/cost-centers") {
      return anyOf(
        requirement("factory/cost-centers"),
        requirement("factory/accounts"),
        requirement("factory/vouchers"),
        requirement("factory/daybook")
      );
    }
    // Historical previews/applications, expense reports, automation and
    // center management require Finance page access, not a voucher/daybook
    // page alone.
    return finance;
  }
  return null;
}
export function accountingAccess(path: string): FactoryApiAccessRequirement | null {
  // Accounting pages and their Factory-owned detail/actions.
  if (hasPrefix(path, "/accounts") || hasPrefix(path, "/ledger-monthly") || hasPrefix(path, "/ledger-vouchers")) {
    return requirement("factory/accounts");
  }
  if (hasPrefix(path, "/voucher-detail") || hasPrefix(path, "/factory-vouchers")) {
    return requirement("factory/vouchers");
  }
  if (hasPrefix(path, "/daybook")) {
    if (/\/edits(?:\/|$)/.test(path)) {
      return requirement("factory/daybook", ["hide_tab_daybook_activity"]);
    }
    return requirement("factory/daybook", ["hide_tab_daybook_transactions"]);
  }
  return null;
}
