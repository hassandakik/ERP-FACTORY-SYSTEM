import { parseListPagination, wantsListPagination } from "../../lib/listPagination";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, NextFunction, Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { requireAuth } from "../../auth";
import { db } from "../../db";
import { sendHttpError } from "../../lib/httpHandlers";
import { authorizeCompanyIdParam } from "../helpers/supplierBalanceHelpers";
import { getCustomerByLedgerId } from "../../lib/factoryCustomerLedger";
import { bankAccounts, customers, employees, fixedAssets, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { StatementPage } from "../../services/account-transaction-pagination/_helpersTypes";
import { dateContext, exposePaginationHeaders, parseContinuousWindow, wantsContinuous } from "./_helpers";
import { PAGE_SIZES } from "../../services/account-transaction-pagination/statementPages";
import { runVoucherEntryStatement } from "../../services/account-transaction-pagination/voucherEntryStatement";
import { runCustomerBalanceStatement } from "../../services/account-transaction-pagination/customerBalanceStatement";
import { readPropertiesFreightStatement } from "../../services/intercompany/read-freight-statement/readPropertiesFreightStatement";
import { runWithUserCompanies } from "../../services/security/addedCompanyScope";
import { ContinuousCursorError } from "../../lib/continuousCursor";

/** An account may belong to any of the user's companies; each handler checks membership once it has read the account. */
export function registerAccountTransactionPaginationRoutes(app: Express): void {
  const guard =
    (handler: (req: Request, res: Response) => Promise<Response | void>) =>
    async (req: Request, res: Response, next: NextFunction) => {
      if (req.query.history === "complete" || !(wantsContinuous(req) || wantsListPagination(req.query))) return next();
      try {
        await runWithUserCompanies(req.session?.userId, () => handler(req, res));
      } catch (error: unknown) {
        if (error instanceof ContinuousCursorError) {
          return res.status(400).json({ message: error.message, code: error.code });
        }
        return sendHttpError(res, error);
      }
    };

  const send = (res: Response, page: StatementPage): Response => {
    exposePaginationHeaders(res, page);
    return res.json(page);
  };

  app.get(
    "/api/accounts/ledger/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid ledger account ID" });
      }
      const [account] = await db
        .select({ companyId: ledgerAccounts.companyId })
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.id, accountId), isNull(ledgerAccounts.deletedAt)))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Ledger account not found" });
      if ((await authorizeCompanyIdParam(req, account.companyId)) === null) {
        return res.status(403).json({ message: "No access to this account's company" });
      }

      if (req.query.freightHistory === "1") {
        const userId = String(req.session.userId ?? req.user?.id ?? "");
        const companyId = req.session.currentCompanyId;
        if (
          !userId ||
          companyId !== account.companyId ||
          !hasRolePermission(req.session.currentRole, "system.developer")
        ) {
          return res.status(403).json({ message: "Freight history requires active Properties Developer access" });
        }
        return res.json(await readPropertiesFreightStatement({ accountId, companyId, userId, role: "Developer" }));
      }

      const pagination = parseListPagination(req.query, PAGE_SIZES);
      const continuous = parseContinuousWindow(req);
      const dates = dateContext(req);
      // A ledger account a customer owns is that customer's ledger statement
      // (the balance engine rolls its lines into the customer), with amounts
      // not yet in the ledger in a separate `notInLedger` section.
      const linkedCustomer = await getCustomerByLedgerId(accountId);
      if (linkedCustomer && linkedCustomer.companyId === account.companyId) {
        return send(
          res,
          await runCustomerBalanceStatement({
            customerId: linkedCustomer.id,
            companyId: linkedCustomer.companyId,
            pagination,
            dates,
            continuous,
          })
        );
      }
      return send(
        res,
        await runVoucherEntryStatement({
          kind: "ledger",
          accountId,
          companyId: account.companyId,
          pagination,
          dates,
          continuous,
        })
      );
    })
  );

  app.get(
    "/api/accounts/bank/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid bank account ID" });
      }
      const [account] = await db
        .select({ companyId: bankAccounts.companyId })
        .from(bankAccounts)
        .where(eq(bankAccounts.id, accountId))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Bank account not found" });
      if ((await authorizeCompanyIdParam(req, account.companyId)) === null) {
        return res.status(403).json({ message: "No access to this account's company" });
      }
      return send(
        res,
        await runVoucherEntryStatement({
          kind: "bank",
          accountId,
          companyId: account.companyId,
          pagination: parseListPagination(req.query, PAGE_SIZES),
          dates: dateContext(req),
          continuous: parseContinuousWindow(req),
        })
      );
    })
  );

  app.get(
    "/api/accounts/fixed-asset/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid fixed asset ID" });
      }
      const [account] = await db
        .select({ companyId: fixedAssets.companyId })
        .from(fixedAssets)
        .where(eq(fixedAssets.id, accountId))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Fixed asset not found" });
      if ((await authorizeCompanyIdParam(req, account.companyId)) === null) {
        return res.status(403).json({ message: "No access to this account's company" });
      }
      return send(
        res,
        await runVoucherEntryStatement({
          kind: "fixed-asset",
          accountId,
          companyId: account.companyId,
          pagination: parseListPagination(req.query, PAGE_SIZES),
          dates: dateContext(req),
          continuous: parseContinuousWindow(req),
        })
      );
    })
  );

  app.get(
    "/api/accounts/supplier/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid supplier ID" });
      }
      const requestedCompanyId =
        typeof req.query.companyId === "string"
          ? Number.parseInt(req.query.companyId, 10)
          : req.session.currentCompanyId;
      const companyId = await authorizeCompanyIdParam(req, requestedCompanyId);
      if (companyId === null) {
        return res.status(403).json({ message: "No access to this company" });
      }
      const [supplier] = await db
        .select({ id: companyScopedSuppliers.id })
        .from(companyScopedSuppliers)
        .where(
          and(
            eq(companyScopedSuppliers.id, accountId),
            eq(companyScopedSuppliers.companyId, companyId),
            isNull(companyScopedSuppliers.deletedAt)
          )
        )
        .limit(1);
      if (!supplier) return res.status(404).json({ message: "Supplier not found" });
      return send(
        res,
        await runVoucherEntryStatement({
          kind: "supplier",
          accountId,
          companyId,
          pagination: parseListPagination(req.query, PAGE_SIZES),
          dates: dateContext(req),
          continuous: parseContinuousWindow(req),
        })
      );
    })
  );

  app.get(
    "/api/accounts/employee/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid employee ID" });
      }
      const [account] = await db
        .select({ companyId: employees.companyId })
        .from(employees)
        .where(eq(employees.id, accountId))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Employee not found" });
      if ((await authorizeCompanyIdParam(req, account.companyId)) === null) {
        return res.status(403).json({ message: "No access to this account's company" });
      }
      return send(
        res,
        await runVoucherEntryStatement({
          kind: "employee",
          accountId,
          companyId: account.companyId,
          pagination: parseListPagination(req.query, PAGE_SIZES),
          dates: dateContext(req),
          continuous: parseContinuousWindow(req),
        })
      );
    })
  );

  app.get(
    "/api/accounts/customer/:id/transactions",
    requireAuth,
    guard(async (req, res) => {
      const accountId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(accountId)) {
        return res.status(400).json({ message: "Invalid customer ID" });
      }
      const [account] = await db
        .select({ companyId: customers.companyId })
        .from(customers)
        .where(eq(customers.id, accountId))
        .limit(1);
      if (!account) return res.status(404).json({ message: "Customer not found" });
      if ((await authorizeCompanyIdParam(req, account.companyId)) === null) {
        return res.status(403).json({ message: "No access to this account's company" });
      }
      return send(
        res,
        await runCustomerBalanceStatement({
          customerId: accountId,
          companyId: account.companyId,
          pagination: parseListPagination(req.query, PAGE_SIZES),
          dates: dateContext(req),
          continuous: parseContinuousWindow(req),
        })
      );
    })
  );
}
