import type { Request } from "express";
import {
  anyOf,
  hasPrefix,
  isWrite,
  requirement,
  type FactoryApiAccessRequirement,
} from "./factoryBackendAccessBoundaryRules";
import {
  PAYROLL_WORKERS,
  PAYROLL_EMPLOYEES,
  EMPLOYEES_PAYROLL,
  EMPLOYEES_ATTENDANCE,
  EMPLOYEES_ADVANCES,
  EMPLOYEES_BONUSES,
} from "./factoryBackendAccessRequirementHelpers";

export function resolveFinanceRequirement(req: Request, path: string): FactoryApiAccessRequirement | null {
  const costCenterPath = path.toLowerCase();
  if (hasPrefix(costCenterPath, "/cost-centers")) return resolveCostCenterRequirement(req, costCenterPath);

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

// Cost-center sources have independent permission boundaries; match them before
// falling back to the Finance workspace.
function resolveCostCenterRequirement(req: Request, costCenterPath: string): FactoryApiAccessRequirement {
  const finance = anyOf(requirement("factory/cost-centers"), requirement("factory/accounts"));
  // hasPrefix() appends the separator itself; these prefixes must not end in "/".
  const isVoucherSource =
    hasPrefix(costCenterPath, "/cost-centers/voucher") ||
    hasPrefix(costCenterPath, "/cost-centers/allocations/voucher_entry");
  if (isVoucherSource) {
    return anyOf(requirement("factory/cost-centers"), requirement("factory/accounts"), requirement("factory/vouchers"));
  }
  if (hasPrefix(costCenterPath, "/cost-centers/allocations/factory_daybook")) {
    return anyOf(requirement("factory/cost-centers"), requirement("factory/accounts"), requirement("factory/daybook"));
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

export function resolvePayrollRequirement(req: Request, path: string): FactoryApiAccessRequirement | null {
  // Employee sub-tabs are separate API families rather than /employees children.
  if (hasPrefix(path, "/employee-payroll-preview")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_PAYROLL]);
  }
  if (hasPrefix(path, "/employee-attendance")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_ATTENDANCE]);
  }
  if (hasPrefix(path, "/employee-advances") || hasPrefix(path, "/employee-advance-repayments")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_ADVANCES]);
  }
  if (hasPrefix(path, "/employee-bonuses")) {
    return requirement("factory/payroll-hub", [PAYROLL_EMPLOYEES, EMPLOYEES_BONUSES]);
  }
  if (hasPrefix(path, "/worker-bonuses")) {
    return requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_bonuses"]);
  }

  // Worker categories/pickers are intentionally shared by Stock Entry,
  // Production Targets and Worker management. Requiring only one parent page
  // would incorrectly break the other two permitted surfaces.
  if (hasPrefix(path, "/worker-categories")) {
    if (isWrite(req)) {
      return anyOf(
        requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
        requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_categories"])
      );
    }
    return anyOf(
      requirement("factory/stock-entry", ["hide_tab_stockentry_entry"]),
      requirement("factory/stock-entry", ["hide_tab_stockentry_production_targets"]),
      requirement("factory/payroll-hub", [PAYROLL_WORKERS, "hide_tab_workers_categories"])
    );
  }

  return null;
}
