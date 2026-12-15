import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { storage } from "../../storage";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import {
  globalLedgerAccountKey,
  isGlobalLedgerCompanyType,
  isGlobalLedgerGroupId,
  parseGlobalLedgerAccountKey,
} from "@shared/globalLedgerPolicy";
import { z } from "zod";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import {
  changeSharedGlobalLedgerGroup,
  changeSharedGlobalLedgerPin,
  readSharedGlobalLedgerSelections,
} from "../../services/globalLedgerPins";
import { loadAccountListBalances } from "./loadAccountListBalances";
import { buildAccountListEntries } from "./buildAccountListEntries";
import { hasCompanyFeaturePermissions } from "../../lib/permissionMiddleware";
import { getAccessibleCompanyIds } from "../../security/companyAccessBoundary";
import { resolveCanonicalContext } from "../../security/access/companyScopeStageHelpers";
import { ActiveCompanyPermissionContextError } from "../../services/security/activeCompanyPermissionContext";
import { loadErpReportHiddenFields } from "../../services/security/filterReportReadAccess";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../../services/security/companyRequestRuntimeContext";
import { serveAccountListForCompany } from "./all";
import { readAgentLedgerTransactions } from "./accountTransactionRoutes";
import { readAgentSupplierTransactions } from "./historicalSupplierReferenceRoutes";
import {
  readAgentAssetTransactions,
  readAgentBankTransactions,
  readAgentEmployeeTransactions,
} from "./accountTransactionRoutesHandlers";
import { handleGetAccountsCustomerIdTransactions } from "./accountTransactionRoutesCustomer";
import { defined } from "@shared/defined";

const statementHandlers = new Map<string, (req: Request, res: Response) => Promise<unknown>>([
  ["ledger", readAgentLedgerTransactions],
  ["supplier", readAgentSupplierTransactions],
  ["bank", readAgentBankTransactions],
  ["fixed-asset", readAgentAssetTransactions],
  ["employee", readAgentEmployeeTransactions],
  ["customer", handleGetAccountsCustomerIdTransactions],
]);

function positiveId(value: unknown): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}

function canManagePins(req: Request): boolean {
  const role = req._activeCompanyPermissionContext?.role;
  return (
    !!role &&
    !hasRolePermission(role, "pos.terminal") &&
    !hasRolePermission(role, "restricted.view_only") &&
    !hasRolePermission(role, "restricted.create_only")
  );
}

const accountKeySchema = z
  .string()
  .max(80)
  .refine((value) => parseGlobalLedgerAccountKey(value)?.key === value, "Invalid account key");
const groupIdSchema = z.string().refine(isGlobalLedgerGroupId, "Invalid group ID");
const groupNameSchema = z.string().trim().min(1).max(80);
const pinInput = {
  query: emptyQuery,
  body: z.strictObject({
    accountKey: accountKeySchema,
    pinned: z.boolean(),
    groupId: groupIdSchema.nullable().optional(),
  }),
} satisfies RequestSchemas;
const movePinInput = {
  query: emptyQuery,
  body: z.strictObject({ accountKey: accountKeySchema, groupId: groupIdSchema.nullable() }),
} satisfies RequestSchemas;
const groupInput = {
  query: emptyQuery,
  body: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), name: groupNameSchema }),
    z.strictObject({ action: z.literal("rename"), groupId: groupIdSchema, name: groupNameSchema }),
    z.strictObject({ action: z.literal("remove"), groupId: groupIdSchema }),
  ]),
} satisfies RequestSchemas;

async function allowed(req: Request): Promise<boolean> {
  const context = await resolveCanonicalContext(req, false);
  req._activeCompanyPermissionContext = context;
  if (context.assignedLocationId !== null || context.posViewOnly || hasRolePermission(context.role, "pos.terminal"))
    return false;
  const hidden = hasRolePermission(context.role, "system.admin") ? [] : await loadErpReportHiddenFields(context.userId);
  return (
    !hidden.includes("accounts_balances") &&
    !hidden.includes("voucher_amounts") &&
    (await hasCompanyFeaturePermissions(req, ["mod_accounting", "fld_account_balances"]))
  );
}

/** Only after canonical membership is proven, derive a request-local source
 * company. Never mutate the real session or loosen the target database scope. */
async function withSource<T>(
  req: Request,
  targetId: number,
  accessible: ReadonlySet<number>,
  query: Request["query"],
  run: (scoped: Request) => Promise<T>
): Promise<T | null> {
  if (!accessible.has(targetId)) return null;
  const scoped = Object.create(req) as Request;
  Object.defineProperties(scoped, {
    session: { value: { ...req.session, currentCompanyId: targetId, factoryCompanyId: undefined } },
    query: { value: query },
    _activeCompanyPermissionContext: { value: undefined, writable: true },
  });
  return runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(targetId), async () => {
    const company = await storage.getCompanyById(targetId);
    if (!company?.active || !isGlobalLedgerCompanyType(company.companyType)) return null;
    try {
      if (!(await allowed(scoped))) return null;
    } catch (error) {
      if (error instanceof ActiveCompanyPermissionContextError) return null;
      throw error;
    }
    const context = defined(scoped._activeCompanyPermissionContext, "active company permission context");
    scoped.session.currentRole = context.role;
    return runWithCompanyRequestRuntimeContext(
      {
        userId: context.userId,
        companyId: targetId,
        authorizedCompanyIds: [],
        role: context.role,
        developerBypass: context.developerBypass,
        method: req.method,
        path: req.path,
      },
      () => run(scoped)
    );
  });
}

async function accessibleFromActive(req: Request): Promise<Set<number> | null> {
  const context = await resolveCanonicalContext(req, false);
  const company = await storage.getCompanyById(context.companyId);
  if (!company?.active || !isGlobalLedgerCompanyType(company.companyType) || !(await allowed(req))) return null;
  const accessible = await getAccessibleCompanyIds(context.userId);
  return accessible.has(context.companyId) ? accessible : null;
}

function deny(res: Response) {
  return res.status(403).json({ message: "Global Ledger is not available for this company or your permissions." });
}

function fail(res: Response, error: unknown) {
  if (error instanceof ActiveCompanyPermissionContextError) return deny(res);
  return res.status(500).json({ message: "Unable to load Global Ledger. Please try again." });
}

export function registerGlobalLedgerRoutes(app: Express) {
  app.get("/api/global-ledger/companies", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const companies: { id: number; name: string; canManage: boolean }[] = [];
      const canManage = canManagePins(req);
      for (const id of accessible) {
        const company = await withSource(req, id, accessible, {}, async (scoped) => {
          const row = await storage.getCompanyById(id);
          return row ? { id: row.id, name: row.name, canManage: canManage && canManagePins(scoped) } : null;
        });
        if (company) companies.push(company);
      }
      companies.sort((a, b) => a.name.localeCompare(b.name));
      return res.json({ userId: req.session.userId, companies, canManage });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.get("/api/global-ledger/pins", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const { pins, groups } = await readSharedGlobalLedgerSelections();
      const candidates = pins.flatMap((pin) => {
        const identity = parseGlobalLedgerAccountKey(pin.accountKey);
        return identity && accessible.has(identity.companyId) ? [{ pin, companyId: identity.companyId }] : [];
      });
      const authorized = new Set<number>();
      for (const id of new Set(candidates.map((pin) => pin.companyId))) {
        // The list is shared, but membership by itself never grants accounting
        // visibility. Apply the same source role and field permissions as statements.
        if (await withSource(req, id, accessible, {}, async () => true)) authorized.add(id);
      }
      return res.json({
        pins: candidates.filter((pin) => authorized.has(pin.companyId)).map((item) => item.pin),
        groups,
      });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.put("/api/global-ledger/pins", requireAuth, validateRequest(pinInput), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible || !canManagePins(req)) return deny(res);
      const { accountKey, pinned, groupId } = validatedInput(req, pinInput).body;
      const pin = defined(parseGlobalLedgerAccountKey(accountKey), "validated global ledger account key");
      const result = await withSource(req, pin.companyId, accessible, { balanceBasis: "book" }, async (scoped) => {
        if (!canManagePins(scoped)) return "denied";
        if (pinned) {
          // Only accounts actually selectable in the source company's Agent
          // Ledger catalog may become shared pins. Never trust client names.
          const entries = buildAccountListEntries(await loadAccountListBalances(scoped, pin.companyId), pin.companyId);
          const exists = [...entries.accounts, ...entries.supplierAccountsList].some(
            (account) => globalLedgerAccountKey(pin.companyId, account.type, account.accountId) === accountKey
          );
          if (!exists) return "missing";
        }
        // Removing a shared pin removes its display setting only, including
        // when the source account has already been archived.
        return changeSharedGlobalLedgerPin(accountKey, { pinned, groupId });
      });
      if (result === null || result === "denied") return deny(res);
      if (result === "missing-group") return res.status(404).json({ message: "This group no longer exists." });
      if (result === "missing") return res.status(404).json({ message: "Account is not available in this company." });
      return res.json({ accountKey, pinned, success: true });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.patch("/api/global-ledger/pins", requireAuth, validateRequest(movePinInput), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible || !canManagePins(req)) return deny(res);
      const { accountKey, groupId } = validatedInput(req, movePinInput).body;
      const pin = defined(parseGlobalLedgerAccountKey(accountKey), "validated global ledger account key");
      const result = await withSource(req, pin.companyId, accessible, {}, async (scoped) =>
        canManagePins(scoped) ? changeSharedGlobalLedgerPin(accountKey, { groupId }) : "denied"
      );
      if (result === null || result === "denied") return deny(res);
      if (result !== "saved")
        return res
          .status(404)
          .json({
            message:
              result === "missing-group"
                ? "This group no longer exists."
                : "This account is no longer on the Global Ledger.",
          });
      return res.json({ success: true });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.put("/api/global-ledger/groups", requireAuth, validateRequest(groupInput), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      if (!(await accessibleFromActive(req)) || !canManagePins(req)) return deny(res);
      const result = await changeSharedGlobalLedgerGroup(validatedInput(req, groupInput).body);
      if (result === "missing") return res.status(404).json({ message: "This group no longer exists." });
      return res.json({ success: true });
    } catch (error) {
      return fail(res, error);
    }
  });

  app.get("/api/global-ledger/:targetId/accounts", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const targetId = positiveId(req.params.targetId);
      if (!targetId) return res.status(400).json({ message: "Invalid company." });
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const result = await withSource(req, targetId, accessible, { balanceBasis: "book" }, async (scoped) => {
        await serveAccountListForCompany(scoped, res, targetId);
        return true;
      });
      if (result === null) return deny(res);
    } catch (error) {
      if (!res.headersSent) return fail(res, error);
    }
  });

  app.get("/api/global-ledger/:targetId/:type/:id/transactions", requireAuth, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const targetId = positiveId(req.params.targetId);
      const handler = statementHandlers.get(req.params.type);
      if (!targetId || !positiveId(req.params.id) || !handler)
        return res.status(400).json({ message: "Invalid account." });
      const allowedKeys = new Set([
        "startDate",
        "endDate",
        "history",
        "historyCompanyId",
        "historyLimit",
        "historyOffset",
        "historyToken",
      ]);
      if (
        Object.keys(req.query).some((key) => !allowedKeys.has(key)) ||
        req.query.history !== "complete" ||
        req.query.historyCompanyId !== String(targetId)
      ) {
        return res.status(400).json({ message: "A complete source-company statement is required." });
      }
      const accessible = await accessibleFromActive(req);
      if (!accessible) return deny(res);
      const result = await withSource(req, targetId, accessible, req.query, async (scoped) => {
        await handler(scoped, res);
        return true;
      });
      if (result === null) return deny(res);
    } catch (error) {
      if (!res.headersSent) return fail(res, error);
    }
  });
}
