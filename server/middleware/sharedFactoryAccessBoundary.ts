import type { NextFunction, Request, Response } from "express";
import { resolveFactoryPageKey } from "@shared/factoryAccessRegistry";
import {
  getFactoryAccessState,
  sendFactoryAccessDenied,
  type FactoryAccessDecision,
} from "../lib/factoryAccessControl";
import {
  page,
  VOUCHERS_PAGE,
  ACCOUNTS_PAGE,
  DAYBOOK_PAGE,
  VOUCHER_TABS,
  voucherRequirementsForType,
  existingVoucherRequirements,
  ownerMismatch,
  rawMaterialAccountPickerRequirements,
  evaluateRequirement,
  type SharedFactoryRequirement,
} from "./sharedFactoryAccessBoundaryHelpers";
export type { SharedFactoryRequirement } from "./sharedFactoryAccessBoundaryHelpers";

const accountingPrefixes = [
  "/api/accounting/factory-production/",
  "/api/accounting/rollout/",
  "/api/accounting/unified-dashboard",
  "/api/accounting/fiscal-review/",
  "/api/accounting/statements/",
  "/api/accounting/history/",
  "/api/accounting/consolidation/",
  "/api/accounting/rentals/",
  "/api/accounting/monetary-fx/",
  "/api/accounting/cash-bank/",
];

function matchesResource(path: string, resource: string) {
  return path === resource || path.startsWith(resource + "/");
}

function accountRequirementsForRequest(req: Request, path: string, method: string): SharedFactoryRequirement[] {
  if (path.startsWith("/api/accounts/voucher-sidebar")) {
    return [page(ACCOUNTS_PAGE, "hide_tab_accounts_view"), page(VOUCHERS_PAGE)];
  }
  const accountRequirements = [
    page(ACCOUNTS_PAGE, "hide_tab_accounts_view"),
    page(VOUCHERS_PAGE),
    page("factory/payroll-hub"),
    page("factory/import"),
    page("factory/settings"),
    ...rawMaterialAccountPickerRequirements(req, path, method),
  ];

  // Factory Daybook's voucher details show current account balances. Allow
  // only the single READ-ONLY ledger-balance endpoint from its Transactions
  // tab; do not grant Daybook account catalogs, statements or write actions.
  if (["GET", "HEAD"].includes(method) && /^\/api\/accounts\/ledger\/\d+\/balance$/.test(path)) {
    accountRequirements.push(page(DAYBOOK_PAGE, "hide_tab_daybook_transactions"));
  }

  if (isAccountGroupOperation(path, method)) accountRequirements.push(page("factory/account-groups"));
  if (isInvoiceAccountRead(path, method)) accountRequirements.push(page("factory/invoicing"));
  if (isAgentAccountRead(path, method)) accountRequirements.push(page("factory/agents"));
  return accountRequirements;
}
// The Factory Account Groups page is a separate admin/owner/developer
// surface built on ledger accounts. Grant only its actual group operations,
// not arbitrary account deletion, balance changes, bank APIs, or voucher APIs.

function isAccountGroupOperation(path: string, method: string) {
  return (
    (path === "/api/ledger-accounts" && ["GET", "HEAD", "POST"].includes(method)) ||
    (method === "PUT" && /^\/api\/ledger-accounts\/\d+$/.test(path)) ||
    (method === "PATCH" && path === "/api/ledger-accounts/bulk-assign-parent")
  );
}
// Invoicing needs read-only ledger/bank options for Freight & Charges and
// invoice account pickers. Keep mutations excluded so Invoicing access
// cannot create/edit/delete accounting records.

function isInvoiceAccountRead(path: string, method: string) {
  return (
    ["GET", "HEAD", "OPTIONS"].includes(method) &&
    (matchesResource(path, "/api/ledger-accounts") || matchesResource(path, "/api/bank-accounts"))
  );
}
// Agent Ledger resolves pinned agent rows against the shared account catalog
// and then reads the selected account's statement. Keep this strictly
// read-only so Agent Ledger cannot gain normal account mutation access.

function isAgentAccountRead(path: string, method: string) {
  return (
    ["GET", "HEAD", "OPTIONS"].includes(method) &&
    (path === "/api/accounts/all" || /^\/api\/accounts\/[^/]+\/[^/]+\/(?:transactions|pre-period-balance)$/.test(path))
  );
}

function voucherReadRequirements() {
  return [
    page(VOUCHERS_PAGE),
    page(ACCOUNTS_PAGE, "hide_tab_accounts_view"),
    page(ACCOUNTS_PAGE, "hide_tab_accounts_find_voucher"),
    page(DAYBOOK_PAGE, "hide_tab_daybook_transactions"),
  ];
}

function voucherPageRequirements(path: string, req: Request) {
  if (path === "/api/vouchers/bulk-delete") {
    return [page(VOUCHERS_PAGE), page(ACCOUNTS_PAGE, "hide_tab_accounts_view")];
  }

  if (matchesResource(path, "/api/vouchers/search")) {
    return [page(ACCOUNTS_PAGE, "hide_tab_accounts_find_voucher"), page(VOUCHERS_PAGE)];
  }

  if (path === "/api/vouchers/payment-receipt" || /^\/api\/vouchers\/\d+\/payment-receipt$/.test(path)) {
    const type = String(req.body?.voucherType ?? "").toLowerCase();
    if (type === "payment") return [page(VOUCHERS_PAGE, VOUCHER_TABS.payment)];
    if (type === "receipt") return [page(VOUCHERS_PAGE, VOUCHER_TABS.receipt)];
    return [page(VOUCHERS_PAGE, VOUCHER_TABS.payment), page(VOUCHERS_PAGE, VOUCHER_TABS.receipt)];
  }

  if (matchesResource(path, "/api/vouchers/journal") || matchesResource(path, "/api/vouchers/journal-entries")) {
    return [page(VOUCHERS_PAGE, VOUCHER_TABS.journal)];
  }
  return null;
}
/**
 * Classifies only shared ERP endpoints that are used by Factory Accounts/Vouchers.
 * Ordinary ERP/POS callers remain on their existing permission path unless they
 * explicitly identify as Factory mode or the user is Factory-only.
 */
export async function resolveSharedFactoryRequirements(req: Request): Promise<SharedFactoryRequirement[] | null> {
  // Express routes paths case-insensitively, so match them the same way: an
  // upper-case URL reaches the same handler and must meet the same rule.
  const path = (req.originalUrl.split("?", 1)[0] || req.path).toLowerCase();
  const method = req.method.toUpperCase();

  // Shared cash/bank reconciliation is an accounting surface even though
  // its endpoints are mounted once for ERP, Factory and Properties.

  if (accountingPrefixes.some((prefix) => path.startsWith(prefix)))
    return [page(ACCOUNTS_PAGE, "hide_tab_accounts_view")];
  if (
    ["/api/accounts", "/api/ledger-accounts", "/api/bank-accounts"].some((resource) => matchesResource(path, resource))
  )
    return accountRequirementsForRequest(req, path, method);
  if (matchesResource(path, "/api/daybook")) return [page(DAYBOOK_PAGE, "hide_tab_daybook_transactions")];
  if (path.startsWith("/api/credit-notes")) {
    return [page(VOUCHERS_PAGE, VOUCHER_TABS.creditNote)];
  }

  if (path.startsWith("/api/stock-adjustments")) {
    return [page(VOUCHERS_PAGE, VOUCHER_TABS.adjustment)];
  }

  const transferRoutes = ["/api/stock-transfers", "/api/stock-transfer-revisions", "/api/stock-transfer-import"];
  if (transferRoutes.some((prefix) => path.startsWith(prefix))) {
    return [page(VOUCHERS_PAGE, VOUCHER_TABS.transfer), page(VOUCHERS_PAGE, VOUCHER_TABS.transferOrder)];
  }

  if (path.startsWith("/api/voucher-entries") || path.startsWith("/api/voucher-detail")) {
    return voucherReadRequirements();
  }
  const requirement = voucherPageRequirements(path, req);
  if (requirement) return requirement;
  if (path === "/api/vouchers/with-entries") {
    return voucherRequirementsForType(req.body?.voucher?.voucherType ?? req.body?.voucherType ?? "Journal");
  }

  if (path === "/api/vouchers" && method === "POST") {
    return voucherRequirementsForType(req.body?.voucherType);
  }

  const voucherIdMatch = path.match(/^\/api\/vouchers\/(\d+)(?:\/.*)?$/);
  if (voucherIdMatch && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    return existingVoucherRequirements(req, Number(voucherIdMatch[1]));
  }

  if (matchesResource(path, "/api/vouchers")) {
    return voucherReadRequirements();
  }
  return null;
}

export async function enforceSharedFactoryAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.session?.userId) {
    next();
    return;
  }

  try {
    const requirements = await resolveSharedFactoryRequirements(req);
    if (!requirements) {
      next();
      return;
    }

    const factoryMode = String(req.get("X-App-Mode") || "").toLowerCase() === "factory";
    const state = await getFactoryAccessState(req);
    if (!state) {
      if (factoryMode) {
        sendFactoryAccessDenied(res, {
          allowed: false,
          code: "FACTORY_ACCESS_CONTEXT_MISSING",
          message: "Factory access context is unavailable.",
        });
        return;
      }
      next();
      return;
    }

    // Normal ERP/POS callers keep their existing authorization path. Factory-only
    // accounts cannot bypass Factory restrictions by stripping the mode header.
    if (!factoryMode && state.hasErpAccess) {
      next();
      return;
    }

    let candidates = requirements;
    if (factoryMode) {
      const requestedFactoryPath = String(req.get("X-Factory-Page") || "");
      const currentPageKey = requestedFactoryPath ? resolveFactoryPageKey(requestedFactoryPath) : null;
      if (!currentPageKey) {
        sendFactoryAccessDenied(res, ownerMismatch());
        return;
      }
      candidates = requirements.filter((rule) => rule.pageKey === currentPageKey);
      if (candidates.length === 0) {
        sendFactoryAccessDenied(res, ownerMismatch());
        return;
      }
    }

    let firstDenied: Exclude<FactoryAccessDecision, { allowed: true }> | null = null;
    for (const candidate of candidates) {
      const decision = await evaluateRequirement(req, candidate);
      if (decision.allowed) {
        next();
        return;
      }
      firstDenied ??= decision;
      if (decision.code === "FACTORY_ACCESS_DISABLED") break;
    }

    sendFactoryAccessDenied(res, firstDenied ?? ownerMismatch());
  } catch (error) {
    next(error);
  }
}
