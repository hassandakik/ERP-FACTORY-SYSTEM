// Extracted from ./daybookEditRoutes.ts to keep that module under the source-size cap.
import type { Express, Request, Response } from "express";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { requireAuth } from "../../../auth";
import { validateRequest } from "../../../lib/validateRequest";
import { factoryDaybookEntries, factoryDaybookEntryEdits, vouchers } from "@shared/schema";
import { and, desc, eq, getTableColumns } from "drizzle-orm";
import { toMoney } from "../../../lib/money";
import {
  editPostedFactoryVoucherTx,
  sendVoucherCorrectionRefusal,
} from "../../../services/factory/factoryVoucherCorrection";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import { voucherFxRate } from "./daybookEditPolicy";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import {
  editEntryInput,
  type SavedEntry,
  type DraftEntry,
  editValues,
  savedEntryTx,
} from "../../../services/factory/docs-users/daybookEntryDrafts";

function editAccess(req: Request, res: Response) {
  const rawEntryId = Number(req.params.entryId);
  if (isNaN(rawEntryId)) return void res.status(400).json({ message: "Invalid entry ID" });
  const session = req.session;
  const companyId = session.factoryCompanyId || session.currentCompanyId;
  if (!companyId) return void sendNoCompanySelected(res);
  const userId = session.userId ?? null;
  const { reason } = req.body;

  if (!reason || typeof reason !== "string" || reason.trim().length === 0) {
    return void res.status(400).json({ message: "Edit reason is required" });
  }

  const { canEdit, currentRole } = daybookPermission(session);
  if (!canEdit) return void res.status(403).json({ message: "You do not have permission to edit daybook entries" });

  return { rawEntryId, session, companyId, userId, reason, currentRole };
}
function editRefusal(
  existing: { txDate: string; txType: string },
  currentRole: string,
  session: Request["session"],
  res: Response
) {
  const isPrivilegedRole = ["admin", "owner", "developer"].includes(currentRole);
  if (!isPrivilegedRole && session.daybookEditDays) {
    const entryDate = new Date(existing.txDate);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - session.daybookEditDays);
    if (entryDate < cutoff) {
      return res
        .status(403)
        .json({ message: `Entry is older than ${session.daybookEditDays} days and cannot be edited` });
    }
  }

  // Posted bonus Daybook rows are immutable accounting evidence.
  // Reversal is the only supported correction path for these entries.
  if (
    existing.txType.startsWith("PRODUCTION_TARGET_BONUS_") ||
    existing.txType.startsWith("PRODUCTION_TARGET_WEEKLY_BONUS_")
  ) {
    return res
      .status(409)
      .json({ message: "Posted bonus Daybook entries cannot be edited. Reverse the payment instead." });
  }
}

export function registerDaybookEntryEditRoutes(app: Express) {
  // ─────── DAYBOOK ENTRY EDIT ───────

  app.put(
    "/api/factory/daybook/:entryId",
    requireAuth,
    validateRequest(editEntryInput),
    async (req: Request, res: Response) => {
      try {
        const access = editAccess(req, res);
        if (!access) return;
        const { rawEntryId, session, companyId, userId, reason, currentRole } = access;
        const { description, txDate } = req.body;
        let target: SavedEntry | DraftEntry;

        if (rawEntryId < 0) {
          // ── Synthetic row: backed by a voucher not yet in factory_daybook_entries ──
          // Negative ID means Math.abs(rawEntryId) is the voucher ID.
          const realVoucherId = Math.abs(rawEntryId);
          const [sourceVoucher] = await db
            .select()
            .from(vouchers)
            .where(and(eq(vouchers.id, realVoucherId), eq(vouchers.companyId, companyId)));
          if (!sourceVoucher) return res.status(404).json({ message: "Source voucher not found" });
          const blockedReason = voucherMutationBlockReason(sourceVoucher);
          if (blockedReason) return res.status(409).json({ message: blockedReason });

          const voucherTxTypeMap: Record<string, string> = {
            Payment: "PAYMENT",
            Receipt: "RECEIPT",
            Journal: "JOURNAL",
          };
          const txTypeVal = voucherTxTypeMap[sourceVoucher.voucherType] || "JOURNAL";
          const currency = sourceVoucher.currency || "USD";
          const fxRate = voucherFxRate(sourceVoucher.exchangeRate);
          const amtCurrency = toMoney(sourceVoucher.totalAmount);
          const convertAmount = () => (currency === "USD" ? amtCurrency : amtCurrency.times(fxRate));
          const amtUsd = convertAmount();

          // The real daybook entry this voucher gets, saved together with the edit below
          const resolveDescription = () =>
            description !== undefined
              ? description
              : sourceVoucher.description || `${sourceVoucher.voucherType} voucher #${sourceVoucher.voucherNumber}`;
          target = {
            companyId,
            txDate: sourceVoucher.voucherDate,
            txType: txTypeVal,
            referenceId: realVoucherId,
            referenceTable: "vouchers",
            description: resolveDescription(),
            currencyCode: currency,
            amountCurrency: amtCurrency.toFixed(2),
            fxRateToUsd: fxRate.toFixed(),
            amountUsd: amtUsd.toFixed(2),
            createdBy: userId,
          };
        } else {
          // ── Real daybook entry ────────────────────────────────────────────────
          const [found] = await db
            .select()
            .from(factoryDaybookEntries)
            .where(and(eq(factoryDaybookEntries.id, rawEntryId), eq(factoryDaybookEntries.companyId, companyId)));
          const checkEntry = async () => {
            if (!found) return { value: res.status(404).json({ message: "Daybook entry not found" }) };
            if (found.referenceTable === "vouchers" && found.referenceId) {
              const [sourceVoucher] = await db
                .select()
                .from(vouchers)
                .where(and(eq(vouchers.id, found.referenceId), eq(vouchers.companyId, companyId)));
              const blockedReason = sourceVoucher ? voucherMutationBlockReason(sourceVoucher) : null;
              if (blockedReason) return { value: res.status(409).json({ message: blockedReason }) };
            }
            return null;
          };
          const checkEntryResult = await checkEntry();
          if (checkEntryResult) return checkEntryResult.value;
          target = found;
        }

        const refused = editRefusal(target, currentRole, session, res);
        if (refused) return refused;
        const updates = editValues(req.body);

        // Phase 22 (C): the daybook edit, its edit record and the source voucher's
        // sync commit together; a voucher date change is an edit of the posted
        // voucher (refused with 409 in a closed period — reverse instead —
        // audited before/after otherwise). A description-only sync stays a plain
        // header change (the correction policy allows it).
        const updated = await db.transaction(async (tx) => {
          const existing = await savedEntryTx(tx, target);
          const realEntryId = existing.id;
          const [row] = await tx
            .update(factoryDaybookEntries)
            .set(updates)
            .where(eq(factoryDaybookEntries.id, realEntryId))
            .returning();
          await tx.insert(factoryDaybookEntryEdits).values({
            daybookEntryId: realEntryId,
            editedBy: userId,
            beforeJson: JSON.stringify(existing),
            afterJson: JSON.stringify(row),
            reason: reason.trim(),
          });

          // ── Sync description and date back to the source voucher so Accounts statements stay in sync ──
          if (row.referenceTable === "vouchers" && row.referenceId) {
            const sourceVoucherId = row.referenceId;
            const voucherUpdates: PgUpdateSetSource<typeof vouchers> = {};
            if (description !== undefined) voucherUpdates.description = description;
            if (txDate !== undefined) voucherUpdates.voucherDate = txDate;
            const applyVoucherUpdates = () =>
              tx
                .update(vouchers)
                .set(voucherUpdates)
                .where(and(eq(vouchers.id, sourceVoucherId), eq(vouchers.companyId, companyId)));
            if (txDate !== undefined) {
              await editPostedFactoryVoucherTx(
                tx,
                {
                  companyId,
                  voucherIds: [sourceVoucherId],
                  reason: `factory-daybook-edit: ${reason.trim()}`,
                  actor: { userId, username: req.session.username },
                  newVoucherDate: txDate,
                },
                applyVoucherUpdates
              );
            } else if (Object.keys(voucherUpdates).length > 0) {
              await applyVoucherUpdates();
            }
          }
          return row;
        });

        res.json(updated);
      } catch (error: unknown) {
        if (sendVoucherCorrectionRefusal(res, error)) return;
        logger.error("Error editing daybook entry:", { error: error });
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/factory/daybook/:entryId/edits", requireAuth, (req: Request, res: Response) =>
    sendEntryEdits(req, res)
  );
}

/** One entry's edit history, read only through the company the entry belongs to. */
async function sendEntryEdits(req: Request, res: Response) {
  try {
    const entryId = Number(req.params.entryId);
    const companyId = resolveActiveCompanyId(req);
    if (!companyId) return sendNoCompanySelected(res);
    const edits = await db
      .select(getTableColumns(factoryDaybookEntryEdits))
      .from(factoryDaybookEntryEdits)
      .innerJoin(factoryDaybookEntries, eq(factoryDaybookEntries.id, factoryDaybookEntryEdits.daybookEntryId))
      .where(and(eq(factoryDaybookEntryEdits.daybookEntryId, entryId), eq(factoryDaybookEntries.companyId, companyId)))
      .orderBy(desc(factoryDaybookEntryEdits.editedAt));
    res.json(edits);
  } catch (error: unknown) {
    sendHttpError(res, error);
  }
}
function daybookPermission(session: Request["session"]) {
  const currentRole = (session.currentRole || session.role || "").toLowerCase();
  const canEdit = ["admin", "owner", "developer"].includes(currentRole) || (session.daybookEditDays ?? 0) > 0;
  return { canEdit, currentRole };
}
