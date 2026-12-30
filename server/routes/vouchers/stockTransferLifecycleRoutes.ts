import { transferConfirmation } from "../../services/inventory/stock-transfer-charges/reviewedSourceShortage";
import { authorizeDraftEdit, DraftEditConflict, saveChargedDraft } from "./chargedDraftEdit";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, NextFunction, Request, Response } from "express";
import { z } from "zod";
import { requireAuth, requireNonPOS } from "../../auth";
import { requireActionAccess } from "../../lib/permissionMiddleware";
import {
  emptyBody,
  emptyQuery,
  idParams,
  validateRequest,
  validatedInput,
  type RequestSchemas,
} from "../../lib/validateRequest";
import { db } from "../../db";
import { stockTransferVouchers, vouchers } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  reopenStockTransferAsDraft,
  saveStockTransferLifecycle,
  type StockTransferLifecycleItem,
} from "../../services/stock-transfer-lifecycle/stockTransferLifecycle";
import {
  finalizeStockTransferWithCapture,
  saveStockTransferWithCapture,
} from "../../services/inventory/stockTransferWorkflowCapture";
import {
  expectedVoucherVersion,
  readVoucherEditVersionForClient,
} from "../../services/accounting/voucher/voucherEditVersion";
import { isPhase9LanPrimary } from "../../edge/posOutbox";
import { offlineEdgeText } from "../../i18n/offlineEdgeMessages";
import { sendError } from "./stockTransferLifecycleRoutesHelpers";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";

const lifecycleItemSchema = z.object({
  stockItemId: z.coerce.number().int().positive(),
  sourceLocationId: z.coerce.number().int().positive(),
  quantity: z.coerce.number().positive(),
  rate: z.coerce.number().nonnegative().default(0),
});

const putSchema = z.object({
  destinationLocationId: z.coerce.number().int().positive(),
  notes: z.string().optional().default(""),
  items: z.array(lifecycleItemSchema).min(1),
  /** The editVersion the edit was made against; absent from older clients. */
  expectedVersion: z.string().optional(),
});

const transferPatchSchema = z.object({
  voucherDate: z.string().optional(),
  description: z.string().optional().default(""),
  sourceLocationId: z.coerce.number().int().positive().optional(),
  destinationLocationId: z.coerce.number().int().positive(),
  items: z
    .array(
      z.object({
        stockItemId: z.coerce.number().int().positive(),
        sourceLocationId: z.coerce.number().int().positive().optional(),
        quantity: z.coerce.number().positive(),
        rate: z.coerce.number().nonnegative().default(0),
      })
    )
    .min(1),
});

/** putSchema with unknown fields rejected; the handler still parses (and coerces) with putSchema. */
const putInput = {
  params: idParams,
  query: emptyQuery,
  body: putSchema.extend({ items: z.array(lifecycleItemSchema.strict()).min(1) }).strict(),
} satisfies RequestSchemas;

const approveInput = { params: idParams, query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

async function getVoucher(voucherId: number) {
  const [voucher] = await db.select().from(vouchers).where(eq(vouchers.id, voucherId)).limit(1);
  return voucher;
}

async function reopenPostedTransfer(req: Request, res: Response, companyId: number, voucherId: number) {
  if (hasRolePermission(req.session.currentRole, "pos.terminal")) {
    return res.status(403).json({ message: "POS users cannot reopen a posted stock transfer" });
  }

  const result = await reopenStockTransferAsDraft(
    companyId,
    voucherId,
    { voucherDate: req.body.voucherDate, description: req.body.description },
    { expectedVersion: expectedVoucherVersion(req.body), route: "PATCH /api/vouchers/:id" }
  );
  // The transfer editor saves the lines next, against this version.
  const editVersion = await readVoucherEditVersionForClient(voucherId, companyId);
  return res.json({ success: true, ...result, editVersion });
}

/**
 * Registered before generic and legacy voucher handlers. These handlers own
 * Stock Transfer draft/post transitions only; unrelated voucher types call next().
 */
export function registerStockTransferLifecycleRoutes(app: Express) {
  /**
   * Prevent the editor's two-request PATCH-then-PUT sequence from posting the
   * old draft before its edited item rows are saved. Drafts must be saved while
   * optional, then finalized through the atomic finalize endpoint.
   */
  app.patch("/api/vouchers/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (req.body?.optional === undefined) return next();
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const voucherId = Number(req.params.id);
      if (!Number.isInteger(voucherId) || voucherId <= 0)
        return res.status(400).json({ message: "Invalid voucher ID" });

      const voucher = await getVoucher(voucherId);
      if (
        !voucher ||
        (voucher.voucherType !== "Stock Transfer" &&
          voucher.voucherType !== "StockTransfer" &&
          voucher.voucherType !== "Transfer")
      )
        return next();
      if (voucher.companyId !== companyId)
        return res.status(403).json({ message: "Voucher belongs to a different company" });

      const targetOptional = req.body.optional === true;
      if (targetOptional === voucher.optional) return next();

      if (!targetOptional) {
        return res.status(409).json({
          code: "STOCK_TRANSFER_FINALIZE_REQUIRED",
          message:
            "Save this stock transfer as Optional first, then use Finalize. Finalization revalidates source stock and posts the complete edited order atomically.",
        });
      }

      return await reopenPostedTransfer(req, res, companyId, voucherId);
    } catch (error) {
      return sendError(res, error, "Reopen");
    }
  });

  app.put("/api/stock-transfers/:id", requireAuth, transferConfirmation, validateRequest(putInput), authorizeDraftEdit, async (req: Request, res: Response) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const transferId = validatedInput(req, putInput).params.id;

      const parsed = putSchema.parse(req.body);
      // On the factory LAN server the edit is recorded for the cloud in the same transaction.
      const save = res.locals.chargedDraft ? saveChargedDraft : saveStockTransferWithCapture;
      const result = await save(req, {
        companyId,
        transferId,
        destinationLocationId: parsed.destinationLocationId,
        notes: parsed.notes,
        items: parsed.items,
        versionCheck: { expectedVersion: expectedVoucherVersion(parsed), route: "PUT /api/stock-transfers/:id" },
      });
      return res.json({
        transfer: {
          id: result.transferId,
          voucherId: result.voucherId,
          inventoryApplied: result.inventoryApplied,
        },
        items: result.items,
        lifecycle: result,
        editVersion: await readVoucherEditVersionForClient(result.voucherId, companyId),
      });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: "Invalid stock transfer data", errors: error.issues });
      }
      if (error instanceof DraftEditConflict) return res.status(409).json({ message: error.message });
      return sendError(res, error, "Update");
    }
  });

  /** Shadows the old single-source voucher edit path with multi-source-safe lifecycle logic. */
  app.patch(
    "/api/vouchers/:id/transfer",
    requireAuth,
    transferConfirmation,
    requireNonPOS,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const voucherId = Number(req.params.id);
        if (!Number.isInteger(voucherId) || voucherId <= 0)
          return res.status(400).json({ message: "Invalid voucher ID" });

        const voucher = await getVoucher(voucherId);
        if (
          !voucher ||
          (voucher.voucherType !== "Stock Transfer" &&
            voucher.voucherType !== "StockTransfer" &&
            voucher.voucherType !== "Transfer")
        )
          return next();
        if (voucher.companyId !== companyId)
          return res.status(403).json({ message: "Voucher belongs to a different company" });

        const [transfer] = await db
          .select()
          .from(stockTransferVouchers)
          .where(eq(stockTransferVouchers.voucherId, voucherId))
          .limit(1);
        if (!transfer) return res.status(404).json({ message: "Stock transfer not found" });

        const parsed = transferPatchSchema.parse(req.body);
        const fallbackSourceId = parsed.sourceLocationId;
        const items: StockTransferLifecycleItem[] = parsed.items.map((item) => {
          const sourceLocationId = item.sourceLocationId ?? fallbackSourceId;
          if (!sourceLocationId) throw new Error("Source location is required for every transfer item");
          return { ...item, sourceLocationId };
        });

        const result = await saveStockTransferLifecycle({
          companyId,
          transferId: transfer.id,
          destinationLocationId: parsed.destinationLocationId,
          notes: parsed.description,
          description: parsed.description,
          voucherDate: parsed.voucherDate,
          items,
          versionCheck: {
            expectedVersion: expectedVoucherVersion(req.body),
            route: "PATCH /api/vouchers/:id/transfer",
          },
        });
        return res.json({ success: true, voucherId, transferId: transfer.id, lifecycle: result });
      } catch (error) {
        if (error instanceof z.ZodError) {
          return res.status(400).json({ message: "Invalid stock transfer data", errors: error.issues });
        }
        return sendError(res, error, "Update");
      }
    }
  );

  app.post(
    "/api/vouchers/:id/finalize",
    requireAuth,
    transferConfirmation,
    requireNonPOS,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const voucherId = Number(req.params.id);
        if (!Number.isInteger(voucherId) || voucherId <= 0)
          return res.status(400).json({ message: "Invalid voucher ID" });

        const voucher = await getVoucher(voucherId);
        if (
          !voucher ||
          (voucher.voucherType !== "Stock Transfer" &&
            voucher.voucherType !== "StockTransfer" &&
            voucher.voucherType !== "Transfer")
        ) {
          // The factory LAN server records only transfer finalizes; other vouchers stay online-only.
          if (isPhase9LanPrimary()) {
            return res.status(423).json({
              code: "EDGE_SYNC_UNSUPPORTED_OPERATION",
              message: offlineEdgeText("voucherFinalizeTransfersOnly", req.headers["accept-language"]),
            });
          }
          return next();
        }
        if (voucher.companyId !== companyId)
          return res.status(403).json({ message: "Voucher belongs to a different company" });

        const result = await finalizeStockTransferWithCapture(req, companyId, voucherId);
        return res.json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Finalize");
      }
    }
  );

  /** Explicit approval endpoint for other stock-transfer screens and future workflows. */
  app.post(
    "/api/stock-transfers/:id/approve",
    requireAuth,
    transferConfirmation,
    requireNonPOS,
    requireActionAccess("act_transfer_stock"),
    validateRequest(approveInput),
    async (req: Request, res: Response) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const transferId = validatedInput(req, approveInput).params.id;
        const [transfer] = await db
          .select({ voucherId: stockTransferVouchers.voucherId })
          .from(stockTransferVouchers)
          .where(eq(stockTransferVouchers.id, transferId))
          .limit(1);
        if (!transfer) throw new Error("Stock transfer not found");
        const result = await finalizeStockTransferWithCapture(req, companyId, transfer.voucherId);
        return res.json({ success: true, ...result });
      } catch (error) {
        return sendError(res, error, "Approve");
      }
    }
  );
}
