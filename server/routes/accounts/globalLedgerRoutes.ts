import { parseStrictId } from "../../lib/parseId";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { globalLedgerAccountKey, isGlobalLedgerGroupId, parseGlobalLedgerAccountKey } from "@shared/globalLedgerPolicy";
import { z } from "zod";
import { emptyQuery, validateRequest, validatedInput, type RequestSchemas } from "../../lib/validateRequest";
import {
  changeSharedGlobalLedgerGroup,
  changeSharedGlobalLedgerPin,
  readSharedGlobalLedgerSelections,
} from "../../services/globalLedgerPins";
import { loadAccountListBalances } from "./loadAccountListBalances";
import { buildAccountListEntries } from "./buildAccountListEntries";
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
import {
  accessibleFromActive,
  canManagePins,
  deny,
  fail,
  loadSourceFacts,
  withListedSource,
  withSource,
} from "./globalLedgerAccess";

type StatementHandler = (req: Request, res: Response) => Promise<unknown>;

/** The statement reader for an account type, or null for a type that has none. */
function statementHandlerFor(type: string): StatementHandler | null {
  switch (type) {
    case "ledger":
      return readAgentLedgerTransactions;
    case "supplier":
      return readAgentSupplierTransactions;
    case "bank":
      return readAgentBankTransactions;
    case "fixed-asset":
      return readAgentAssetTransactions;
    case "employee":
      return readAgentEmployeeTransactions;
    case "customer":
      return handleGetAccountsCustomerIdTransactions;
    default:
      return null;
  }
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
  body: z.strictObject({
    accountKey: accountKeySchema,
    groupId: groupIdSchema.nullable(),
    placement: z
      .strictObject({
        anchor: accountKeySchema,
        after: z.boolean(),
        initialOrder: z.array(accountKeySchema).max(5000),
      })
      .optional(),
  }),
} satisfies RequestSchemas;
const groupInput = {
  query: emptyQuery,
  body: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("create"), name: groupNameSchema }),
    z.strictObject({ action: z.literal("rename"), groupId: groupIdSchema, name: groupNameSchema }),
    z.strictObject({ action: z.literal("remove"), groupId: groupIdSchema }),
  ]),
} satisfies RequestSchemas;

/** Pins or unpins a source-company account on the shared Global Ledger. */
async function changePinHandler(req: Request, res: Response) {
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
}

/** Shared pins limited to source companies the user may see statements for. */
async function readPinsHandler(req: Request, res: Response) {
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
    const facts = candidates.length > 0 ? await loadSourceFacts(req, accessible) : undefined;
    for (const id of new Set(candidates.map((pin) => pin.companyId))) {
      // The list is shared, but membership by itself never grants accounting
      // visibility. Apply the same source role and field permissions as statements.
      if (facts && (await withListedSource(req, id, facts, async () => true))) authorized.add(id);
    }
    return res.json({
      pins: candidates.filter((pin) => authorized.has(pin.companyId)).map((item) => item.pin),
      groups,
    });
  } catch (error) {
    return fail(res, error);
  }
}

/** Source companies whose accounts the user may open from the Global Ledger. */
async function readCompaniesHandler(req: Request, res: Response) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const accessible = await accessibleFromActive(req);
    if (!accessible) return deny(res);
    const companies: { id: number; name: string; canManage: boolean }[] = [];
    const canManage = canManagePins(req);
    const facts = await loadSourceFacts(req, accessible);
    for (const id of accessible) {
      const company = await withListedSource(req, id, facts, async (scoped, row) => ({
        id: row.id,
        name: row.name,
        canManage: canManage && canManagePins(scoped),
      }));
      if (company) companies.push(company);
    }
    companies.sort((a, b) => a.name.localeCompare(b.name));
    return res.json({ userId: req.session.userId, companies, canManage });
  } catch (error) {
    return fail(res, error);
  }
}

export function registerGlobalLedgerRoutes(app: Express) {
  app.get("/api/global-ledger/companies", requireAuth, (req, res) => readCompaniesHandler(req, res));

  app.get("/api/global-ledger/pins", requireAuth, (req, res) => readPinsHandler(req, res));

  app.put("/api/global-ledger/pins", requireAuth, validateRequest(pinInput), (req, res) => changePinHandler(req, res));

  app.patch("/api/global-ledger/pins", requireAuth, validateRequest(movePinInput), async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const accessible = await accessibleFromActive(req);
      if (!accessible || !canManagePins(req)) return deny(res);
      const { accountKey, groupId, placement } = validatedInput(req, movePinInput).body;
      if (placement && !(await canReadPlacement(req, accessible, placement))) return deny(res);
      const pin = defined(parseGlobalLedgerAccountKey(accountKey), "validated global ledger account key");
      const result = await withSource(req, pin.companyId, accessible, {}, async (scoped) =>
        canManagePins(scoped) ? changeSharedGlobalLedgerPin(accountKey, { groupId, placement }) : "denied"
      );
      if (result === null || result === "denied") return deny(res);
      if (result !== "saved") return res.status(404).json({ message: missingPinMessage(result) });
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
      const targetId = parseStrictId(req.params.targetId);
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
      const targetId = parseStrictId(req.params.targetId);
      const handler = statementHandlerFor(req.params.type);
      if (!targetId || !parseStrictId(req.params.id) || !handler)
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

async function canReadPlacement(
  req: Request,
  accessible: ReadonlySet<number>,
  placement: { anchor: string; initialOrder: string[] }
) {
  const keys = [placement.anchor, ...placement.initialOrder];
  for (const id of new Set(keys.map((key) => Number(key.split(":")[0])))) {
    if (!(await withSource(req, id, accessible, {}, async () => true))) return false;
  }
  return true;
}

function missingPinMessage(result: "missing-group" | "missing") {
  return result === "missing-group"
    ? "This group no longer exists."
    : "This account is no longer on the Global Ledger.";
}
