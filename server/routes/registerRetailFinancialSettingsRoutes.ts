// Extracted from ./retailFinancialRoutes.ts
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { bankAccounts, ledgerAccounts, posShifts, userLocations } from "@shared/schema";
import { requireAuth, requireNonPOS } from "../auth";
import { db } from "../db";
import { ledgerPostingLeafCondition } from "../services/accounting/postableLedgerAccountPolicy";
import { getErrorMessage, HttpError } from "../lib/httpHandlers";
import { emptyQuery, validateRequest, type RequestSchemas } from "../lib/validateRequest";
import { currentUserId, ensureCompanyLocation, requireRetailCompany } from "./pos/retailPosContext";
import {
  getRetailAccountingSettings,
  RetailAccountConflictError,
  saveRetailAccountingSettings,
} from "../services/retail/retail-financial/retailFinancialService";
import {
  getRetailFinancialReconciliation,
  getRetailShiftSummary,
  getRetailCashDrawerBalance,
  listRetailFinancialAccounts,
} from "../services/retail/retailFinancialQueries";

const nullableId = z.union([z.coerce.number().int().positive(), z.null()]).optional();

const settingsSchema = z.object({
  locationId: nullableId,
  cashLedgerAccountId: nullableId,
  cardLedgerAccountId: nullableId,
  bankLedgerAccountId: nullableId,
  bankAccountId: nullableId,
  mobileLedgerAccountId: nullableId,
  otherLedgerAccountId: nullableId,
  salesRevenueLedgerAccountId: nullableId,
  inventoryAssetLedgerAccountId: nullableId,
  cogsLedgerAccountId: nullableId,
  discountsLedgerAccountId: nullableId,
  taxPayableLedgerAccountId: nullableId,
  storeCreditLedgerAccountId: nullableId,
});

// client/src/pages/retail/RetailFinancialPanel.tsx sends the whole settings row it loaded.
const updateSettingsInput = {
  query: emptyQuery,
  body: settingsSchema
    .extend({
      id: z.unknown().optional(), // sent by RetailFinancialPanel.tsx; not used
      companyId: z.unknown().optional(), // sent by RetailFinancialPanel.tsx; not used (the session company is)
      createdAt: z.unknown().optional(), // sent by RetailFinancialPanel.tsx; not used
      updatedAt: z.unknown().optional(), // sent by RetailFinancialPanel.tsx; not used
    })
    .strict(),
} satisfies RequestSchemas;

async function assertAccountOwnership(companyId: number, patch: z.infer<typeof settingsSchema>): Promise<void> {
  const ledgerIds = [
    patch.cashLedgerAccountId,
    patch.cardLedgerAccountId,
    patch.bankLedgerAccountId,
    patch.mobileLedgerAccountId,
    patch.otherLedgerAccountId,
    patch.salesRevenueLedgerAccountId,
    patch.inventoryAssetLedgerAccountId,
    patch.cogsLedgerAccountId,
    patch.discountsLedgerAccountId,
    patch.taxPayableLedgerAccountId,
    patch.storeCreditLedgerAccountId,
  ].filter((value): value is number => typeof value === "number");

  if (ledgerIds.length) {
    const owned = await db
      .select({ id: ledgerAccounts.id })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.companyId, companyId),
          inArray(ledgerAccounts.id, [...new Set(ledgerIds)]),
          ledgerPostingLeafCondition(companyId)
        )
      );
    if (owned.length !== new Set(ledgerIds).size) {
      throw new HttpError(
        400,
        "One or more Retail ledger accounts are unavailable, belong to another company, or are group headings"
      );
    }
  }
  if (typeof patch.bankAccountId === "number") {
    const [bank] = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.id, patch.bankAccountId)))
      .limit(1);
    if (!bank) throw new Error("Retail bank account belongs to another company");
  }
  if (typeof patch.locationId === "number") await ensureCompanyLocation(companyId, patch.locationId);
}

export async function loadAuthorizedShift(
  companyId: number,
  shiftId: number,
  user: { id?: string | null; role?: string | null } | undefined
) {
  const [shift] = await db
    .select()
    .from(posShifts)
    .where(and(eq(posShifts.id, shiftId), eq(posShifts.companyId, companyId)))
    .limit(1);
  if (!shift) throw new Error("Shift not found");
  if (user && hasRolePermission(user.role, "pos.terminal") && shift.userId !== user.id)
    throw new Error("You can only access your own shift");
  return shift;
}

export function registerRetailFinancialSettingsRoutes(app: Express) {
  app.get("/api/retail/financial/accounts", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      res.json(await listRetailFinancialAccounts(companyId));
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/retail/financial/settings", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const locationId = Number(req.query.locationId);
      const scopedLocation = Number.isInteger(locationId) && locationId > 0 ? locationId : null;
      if (scopedLocation) await ensureCompanyLocation(companyId, scopedLocation);
      res.json(await getRetailAccountingSettings(companyId, scopedLocation));
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.put(
    "/api/retail/financial/settings",
    requireAuth,
    requireNonPOS,
    validateRequest(updateSettingsInput),
    async (req, res) => {
      try {
        const companyId = await requireRetailCompany(req, res);
        if (!companyId) return;
        const parsed = settingsSchema.parse(req.body);
        await assertAccountOwnership(companyId, parsed);
        const { locationId = null, ...patch } = parsed;
        // Saved and audited in one transaction (wave 17 C).
        res.json(
          await saveRetailAccountingSettings(companyId, locationId ?? null, patch, {
            userId: currentUserId(req),
            username: req.user?.username ?? req.session.username ?? "unknown",
          })
        );
      } catch (error) {
        if (error instanceof RetailAccountConflictError) {
          return res.status(409).json({ message: error.message, code: error.code, conflicts: error.conflicts });
        }
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/retail/financial/reconciliation", requireAuth, requireNonPOS, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const locationId = Number(req.query.locationId);
      const scopedLocation = Number.isInteger(locationId) && locationId > 0 ? locationId : null;
      if (scopedLocation) await ensureCompanyLocation(companyId, scopedLocation);
      const parseDate = (raw: unknown): Date | null => {
        if (!raw) return null;
        const date = new Date(String(raw));
        if (Number.isNaN(date.getTime())) throw new Error("Invalid reconciliation date");
        return date;
      };
      res.json(
        await getRetailFinancialReconciliation(companyId, {
          locationId: scopedLocation,
          from: parseDate(req.query.from),
          to: parseDate(req.query.to),
        })
      );
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  // Read-only current balance of the actual drawer ledger; also available
  // before opening a shift. Company and POS assigned-location scoped.
  app.get("/api/pos/retail/shift-ledger-balance", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const locationId = Number(req.query.locationId);
      if (!Number.isSafeInteger(locationId) || locationId <= 0) {
        return res.status(400).json({ message: "Location is required" });
      }
      await ensureCompanyLocation(companyId, locationId);
      if (req.user && hasRolePermission(req.user.role, "pos.terminal")) {
        const [assigned] = await db
          .select({ locationId: userLocations.locationId })
          .from(userLocations)
          .where(
            and(
              eq(userLocations.companyId, companyId),
              eq(userLocations.userId, req.user.id),
              eq(userLocations.locationId, locationId)
            )
          )
          .limit(1);
        if (!assigned) return res.status(403).json({ message: "This location is not assigned to you" });
      }
      const cashAccountId = req.query.cashAccountId == null ? null : Number(req.query.cashAccountId);
      if (cashAccountId != null && (!Number.isSafeInteger(cashAccountId) || cashAccountId <= 0)) {
        return res.status(400).json({ message: "Invalid cash ledger account" });
      }
      res.json(await getRetailCashDrawerBalance(companyId, locationId, cashAccountId));
    } catch (error) {
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/pos/retail/shifts/:id/summary", requireAuth, async (req, res) => {
    try {
      const companyId = await requireRetailCompany(req, res);
      if (!companyId) return;
      const shiftId = Number(req.params.id);
      if (!Number.isInteger(shiftId) || shiftId <= 0) return res.status(400).json({ message: "Invalid shift" });
      await loadAuthorizedShift(companyId, shiftId, req.user);
      res.json(await getRetailShiftSummary(companyId, shiftId));
    } catch (error) {
      const message = getErrorMessage(error);
      res.status(message.includes("only access") ? 403 : 400).json({ message });
    }
  });
}
