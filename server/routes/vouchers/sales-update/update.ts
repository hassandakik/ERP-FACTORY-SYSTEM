import { HttpError } from "../../../lib/httpError";
import { updateVoucherHeaderTx } from "../../../services/vouchers/sales-update/updateVoucherHeaderTx";
import { applyVoucherLineChangesTx } from "../../../services/vouchers/sales-update/applyVoucherLineChangesTx";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
/**
 * voucherSalesUpdateRoutes: VoucherUpdate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage, errorStatus } from "../../../lib/httpHandlers";
import { db, type DbTransaction } from "../../../db";
import { storage } from "../../../storage";
import { requireAuth } from "../../../auth";
import { z } from "zod";
import { emptyQuery, stringParam, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { optionalText, replacementEntryFields } from "../voucherWriteInputSchemas";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  assertNotIntercompanyTransferLeg,
  sendIntercompanyTransferLegRefusal,
} from "../../../services/accounting/intercompanyTransferLegGuard";
import { syncEmployeeBalancesFromEntries } from "../../helpers/_helpers";
import { readVoucherAuditState, writeVoucherAuditTx } from "../../../services/helpers/voucherAuditTrail";
import { vouchers } from "@shared/schema";
import { apiError } from "@shared/i18n/serverMessages";
import { eq, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import {
  assertReplacementEntryAmounts,
  assertValidReplacementEntries,
  replacementErrorStatus,
  storedEntriesAsAmountInput,
  type ReplacementEntryTargets,
} from "../../../services/accounting/voucher/voucherEntryReplacement";
import { stockVoucherTypeRefusal } from "../../../services/accounting/stockVoucherTypes";
import { SaleDateCrossesCutoverError } from "../../../services/accounting/perpetualInventory/saleCogs";
import { sendBaleMirrorMovementRefusal } from "../../../services/accounting/perpetualInventory/cutoverRefusal";
import { assertVoucherEditableTx, sendVoucherCorrectionRefusal } from "../../../services/accounting/voucherCorrection";
import { lockVoucherTx } from "../../../services/accounting/voucherCorrectionHelpers";
import { assertCurrentVoucherVersion } from "../../../services/accounting/voucher/assertEditVersion";
import {
  expectedVoucherVersion,
  readVoucherEditVersion,
} from "../../../services/accounting/voucher/voucherEditVersion";
import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";

/** The columns a voucher edit may set, checked against the vouchers table. */
type VoucherUpdate = PgUpdateSetSource<typeof vouchers>;

/**
 * The header edit and optional line replacement. The Stock Transfer reopen
 * layer (stockTransferLifecycleRoutes.ts) on this path passes the same body on.
 */
const updateVoucherInput = {
  params: z.strictObject({ id: stringParam }),
  query: emptyQuery,
  body: z.strictObject({
    voucherDate: z.string().optional(),
    description: optionalText,
    optional: z.boolean().optional(),
    entries: z
      .array(
        z.strictObject({
          ...replacementEntryFields,
          accountName: z.unknown().optional(), // sent by client/src/pages/daybook/Daybook.tsx edit form; not used
        })
      )
      .optional(),
    voucherType: z.unknown().optional(), // sent by client/src/pages/daybook/Daybook.tsx edit form; not used
    totalAmount: z.unknown().optional(), // sent by the stock transfer/adjustment forms; not used
    // The editVersion the edit was made against; absent from older clients.
    expectedVersion: z.string().optional(),
  }),
} satisfies RequestSchemas;

export function registerVoucherUpdateRoutes(app: Express) {
  app.patch("/api/vouchers/:id", requireAuth, validateRequest(updateVoucherInput), async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) return res.status(400).json({ message: "Invalid voucher ID" });

      const existingVoucher = await storage.getVoucherById(id);
      if (!existingVoucher) return res.status(404).json({ message: "Voucher not found" });
      const blockedVoucherReason = voucherMutationBlockReason(existingVoucher);
      if (blockedVoucherReason) {
        return res.status(403).json({ message: blockedVoucherReason });
      }

      const effectiveCompanyId = resolveActiveCompanyId(req);
      if (existingVoucher.companyId !== effectiveCompanyId) {
        return res.status(403).json({ message: "Access denied: Voucher belongs to a different company" });
      }

      const isPOS = hasRolePermission(req.session.currentRole, "pos.terminal");

      if (isPOS) return await editPosDate(req, res, id, existingVoucher);
      const refusal = checkVoucherEditor(req, res, existingVoucher);
      if (refusal) return refusal;
      // Phase 19 C (MC-2): the date, lines or posted state of an intercompany
      // transfer leg are not changed here (409): the transfer is deleted (both
      // legs) and recorded again. A description-only edit is allowed.

      const financialEdit = changesPosting(req, existingVoucher);
      const processFinancialEdit = async () => {
        if (financialEdit) {
          try {
            await assertNotIntercompanyTransferLeg(id);
          } catch (legError: unknown) {
            if (sendIntercompanyTransferLegRefusal(res, legError)) return { value: undefined };
            throw legError;
          }
        }
        return null;
      };
      const processFinancialEditResult = await processFinancialEdit();
      if (processFinancialEditResult) return processFinancialEditResult.value;

      const oldEntries = await storage.getVoucherEntriesByVoucher(id);
      const wasOptional = existingVoucher.optional;
      const willBeOptional = req.body.optional !== undefined ? req.body.optional === true : wasOptional;
      const replacesEntries = Array.isArray(req.body.entries);
      // Wave 12: a stock adjustment voucher's lines are replaced only through PUT /api/stock-adjustments/:id.
      const stockTypeRefusal = replacesEntries ? stockVoucherTypeRefusal(existingVoucher.voucherType) : null;
      if (stockTypeRefusal) return res.status(stockTypeRefusal.status).json(stockTypeRefusal.body);

      // Lines are replaced only when the request sends them. A header-only edit
      // (date, description, optional flag) used to delete every line.
      let replacementTargets: ReplacementEntryTargets[] = [];
      const replaceVoucherEntries = () => {
        try {
          if (replacesEntries) {
            replacementTargets = assertValidReplacementEntries(
              existingVoucher.voucherType,
              willBeOptional,
              req.body.entries
            );
          } else if (wasOptional && !willBeOptional) {
            // Activating an optional voucher posts its existing lines.
            assertReplacementEntryAmounts(existingVoucher.voucherType, false, storedEntriesAsAmountInput(oldEntries));
          }
        } catch (validationError: unknown) {
          const status = replacementErrorStatus(validationError);
          if (status) return { value: res.status(status).json({ message: getErrorMessage(validationError) }) };
          throw validationError;
        }
        return null;
      };
      const replaceVoucherEntriesResult = replaceVoucherEntries();
      if (replaceVoucherEntriesResult) return replaceVoucherEntriesResult.value;

      // Phase 22 A (correction policy, G10): a change of date, lines or the
      // optional flag (posted -> optional included) is an edit: refused in a
      // closed period (409 VOUCHER_CLOSED_PERIOD_REVERSE_INSTEAD, reverse
      // instead) and audited with the full before/after in an open one. A
      // description-only edit stays allowed.
      const { after, editVersion } = await db.transaction(async (tx) => {
        const before = await openVoucherEditTx(tx, req, existingVoucher, financialEdit);
        // The normal transfer form sends notes again with the lines. For a
        // protected draft the PATCH is only a locked version preflight.
        if (existingVoucher.voucherType === "Stock Transfer" && wasOptional && willBeOptional &&
            !replacesEntries && req.body.totalAmount !== undefined) {
          const draft = await tx.execute(sql`
            SELECT 1 FROM stock_transfer_vouchers s JOIN vouchers v ON v.id=s.voucher_id
            WHERE v.id=${id} AND v.company_id=${existingVoucher.companyId} AND v.optional
              AND v.deleted_at IS NULL AND s.inventory_applied IS FALSE
              AND s.charge_lifecycle->>'status'='draft'
              AND s.charge_voucher_id IS NULL AND s.charge_posting IS NULL
          `);
          if (draft.rows.length) {
            if (financialEdit) throw new HttpError(409, "Keep the original date when editing a charged draft.", "TRANSFER_DATE_LOCKED");
            return { after: before, editVersion: await readVoucherEditVersion(tx, id, existingVoucher.companyId) };
          }
        }
        await updateVoucherHeaderTx(tx, req, existingVoucher);

        await applyVoucherLineChangesTx(tx, existingVoucher, req, replacementTargets, {
          replacesEntries,
          wasOptional,
          willBeOptional,
        });

        const after = await readVoucherAuditState(tx, id);
        if (!after.voucher) throw new Error("Voucher not found after update");

        // Wave 12: employee balances move in this transaction (they used to be
        // written on the pool after commit).
        if (!wasOptional) {
          await syncEmployeeBalancesFromEntries(before.entries, existingVoucher.companyId, true, tx);
        }
        if (!after.voucher.optional) {
          await syncEmployeeBalancesFromEntries(after.entries, existingVoucher.companyId, false, tx);
        }

        // Wave 12 (decision 2): full before/after snapshot in the same transaction;
        // a failed audit write refuses the edit.
        await writeVoucherAuditTx(tx, {
          actor: {
            userId: req.session.userId,
            username: req.session.username,
            companyId: existingVoucher.companyId,
          },
          action: "update",
          voucherId: id,
          before,
          after,
          ...(financialEdit ? { extra: { correctionPolicy: { new: "open-period-edit" } } } : {}),
        });
        return { after, editVersion: await readVoucherEditVersion(tx, id, existingVoucher.companyId) };
      });

      // The transfer editor saves the lines next, against this version.
      res.json({ ...after.voucher, entries: after.entries, editVersion });
    } catch (error: unknown) {
      return sendUpdateFailure(res, error);
    }
  });
}

type ExistingVoucher = NonNullable<Awaited<ReturnType<typeof storage.getVoucherById>>>;
function editVersionCheck(req: Request) {
  return { expectedVersion: expectedVoucherVersion(req.body), route: "PATCH /api/vouchers/:id" };
}

/** Locks the voucher, refuses an edit that is not allowed or out of date, and returns its state before the edit. */
async function openVoucherEditTx(tx: DbTransaction, req: Request, voucher: ExistingVoucher, financialEdit: boolean) {
  const versionCheck = editVersionCheck(req);
  if (financialEdit) {
    const editContext = await assertVoucherEditableTx(tx, voucher.id, {
      companyId: voucher.companyId,
      newVoucherDate: req.body.voucherDate !== undefined ? String(req.body.voucherDate) : null,
      versionCheck,
    });
    return editContext.before;
  }
  await lockVoucherTx(tx, voucher.id, voucher.companyId);
  await assertCurrentVoucherVersion(tx, voucher, versionCheck);
  return readVoucherAuditState(tx, voucher.id);
}

async function editPosDate(req: Request, res: Response, id: number, existingVoucher: ExistingVoucher) {
  if (existingVoucher.voucherType !== "Stock Transfer") {
    return res.status(403).json(apiError("POS_ROUTE_FORBIDDEN"));
  }
  const updates: VoucherUpdate = {};
  if (req.body.voucherDate !== undefined) updates.voucherDate = req.body.voucherDate;
  let editVersion: string | null = null;
  if (Object.keys(updates).length > 0) {
    // Wave 12: the POS date edit is audited in its own transaction (it was unaudited).
    await db.transaction(async (tx) => {
      // Phase 22 A: a re-date is a financial edit (open period only).
      const { before } = await assertVoucherEditableTx(tx, id, {
        companyId: existingVoucher.companyId,
        newVoucherDate: String(updates.voucherDate ?? ""),
        versionCheck: editVersionCheck(req),
      });
      await tx.update(vouchers).set(updates).where(eq(vouchers.id, id));
      const after = await readVoucherAuditState(tx, id);
      await writeVoucherAuditTx(tx, {
        actor: {
          userId: req.session.userId,
          username: req.session.username,
          companyId: existingVoucher.companyId,
        },
        action: "update",
        voucherId: id,
        before,
        after,
        extra: { posDateEdit: { new: true } },
      });
      editVersion = await readVoucherEditVersion(tx, id, existingVoucher.companyId);
    });
  }
  return res.json({ id, ...updates, ...(editVersion ? { editVersion } : {}) });
}

function checkVoucherEditor(req: Request, res: Response, existingVoucher: ExistingVoucher) {
  const userRole = req.session.currentRole;
  if (!userRole) return res.status(403).json({ message: "User role not found" });
  if (!hasRolePermission(userRole, "company.privileged")) {
    if (hasRolePermission(userRole, "company.manager")) {
      const existingDate = new Date(existingVoucher.voucherDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      existingDate.setHours(0, 0, 0, 0);
      if (existingDate.getTime() !== today.getTime()) {
        return res.status(403).json({ message: "Managers can only edit today's vouchers" });
      }
    } else {
      return res.status(403).json({ message: "Insufficient permissions to edit vouchers" });
    }
  }
}
function changesPosting(req: Request, existingVoucher: ExistingVoucher) {
  return (
    (req.body.voucherDate !== undefined && req.body.voucherDate !== existingVoucher.voucherDate) ||
    Array.isArray(req.body.entries) ||
    (req.body.optional !== undefined && req.body.optional !== existingVoucher.optional)
  );
}
function sendUpdateFailure(res: Response, error: unknown) {
  if (sendBaleMirrorMovementRefusal(res, error)) return;
  if (sendVoucherCorrectionRefusal(res, error)) return;
  if (error instanceof SaleDateCrossesCutoverError) {
    return res.status(409).json({ code: error.code, message: error.message, effectiveFrom: error.effectiveFrom });
  }
  res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
}
