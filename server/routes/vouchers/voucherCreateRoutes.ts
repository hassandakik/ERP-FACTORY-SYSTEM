import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { voucherWithEntriesCreateInput } from "./voucherWithEntriesCreateInput";
import { saveStandaloneVoucher } from "./saveStandaloneVoucher";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express } from "express";
import { errorBody, getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { triggerIntercompanyNotifications } from "../intercompany-notification/intercompanyNotificationRoutes";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { autoReallocateLoansAccounts } from "../../lib/transporterAllocation";

import Decimal from "decimal.js";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { stockVoucherTypeRefusal } from "../../services/accounting/stockVoucherTypes";
import { createVoucherWithEntries } from "../../services/accounting/voucher/voucherWithEntriesCreate";
import { sendRequestRefusal } from "../../lib/requestRefusal";
import { validateRequest } from "../../lib/validateRequest";
import { createVoucherInput, createVoucherWithEntriesInput } from "./voucherCreateRoutesSchemas";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionCompanyId } from "../../lib/requestContext";

export function registerVoucherCreateRoutes(app: Express) {
  app.post("/api/vouchers", requireAuth, validateRequest(createVoucherInput), async (req, res) => {
    try {
      const isPOS = hasRolePermission(req.user?.role, "pos.terminal");
      const voucherType = req.body.voucherType;
      const hasPosRouteForbidden = () =>
        isPOS && voucherType !== "StockTransfer" && voucherType !== "Stock Transfer" && voucherType !== "Transfer";
      if (hasPosRouteForbidden()) {
        return res.status(403).json(apiError("POS_ROUTE_FORBIDDEN"));
      }
      // Wave 12: stock adjustment types come only from POST /api/stock-adjustments.
      const stockTypeRefusal = stockVoucherTypeRefusal(voucherType);
      if (stockTypeRefusal) return res.status(stockTypeRefusal.status).json(stockTypeRefusal.body);
      // vouchers.company_id, voucher_number, voucher_type, voucher_date and
      // total_amount are NOT NULL with no default, and none of them was
      // checked before the insert, so a body missing them failed the query as
      // a 500. Validated field by field rather than through
      // insertVoucherSchema: that schema's voucherType enum omits
      // "StockTransfer" and "Transfer", which the POS branch above accepts, so
      // parsing with it would reject POS stock transfers.
      const requiredVoucherFields: Array<[string, unknown]> = [
        ["companyId", req.body.companyId ?? req.session.currentCompanyId],
        ["voucherNumber", req.body.voucherNumber],
        ["voucherType", voucherType],
        ["voucherDate", req.body.voucherDate],
        ["totalAmount", req.body.totalAmount],
      ];
      const missingVoucherField = requiredVoucherFields.find(
        ([, value]) => value === undefined || value === null || value === ""
      );
      if (missingVoucherField) {
        return res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: missingVoucherField[0] });
      }
      // The body used to be spread straight into the insert, so a caller could
      // set any column (deleted_at, shift_id, source_module, ...). Only the
      // header fields the voucher forms send are accepted, and the company is
      // always the session's.
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }
      if (req.body.companyId != null && Number(req.body.companyId) !== companyId) {
        return res.status(403).json({ message: "Vouchers can only be created in the selected company" });
      }
      // Stock forms send float products (qty * rate); the column keeps cents,
      // so round exactly as the database would rather than refuse them.
      let totalAmount: string;
      try {
        const parsedTotal = new Decimal(String(req.body.totalAmount).trim());
        // Mixed production/consumption vouchers are net-valued: production
        // minus consumption. Their legitimate header total can therefore be
        // negative (for example, consuming $393.43 and producing $99.53 gives
        // -$293.90). Other voucher types keep the non-negative boundary.
        const allowsSignedTotal = String(voucherType).trim().toLowerCase() === "mixed";
        if (!parsedTotal.isFinite() || (!allowsSignedTotal && parsedTotal.isNegative())) {
          throw new Error("invalid");
        }
        totalAmount = parsedTotal.toFixed(2);
      } catch {
        return res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "totalAmount" });
      }
      if (req.body.optional !== undefined && typeof req.body.optional !== "boolean") {
        return res.status(400).json({ ...apiError("REQUEST_VALIDATION_FAILED"), field: "optional" });
      }
      const voucher = await saveStandaloneVoucher(req, companyId, totalAmount, voucherType);
      notifyErpCommitted(
        "ERP_VOUCHER_CREATED",
        companyId,
        "voucher",
        voucher.id,
        req.session.userId,
        voucher.voucherNumber,
        "ERP voucher created"
      );
      res.json(voucher);
    } catch (error: unknown) {
      res.status(errorStatus(error)).json({ message: getErrorMessage(error) });
    }
  });

  // Create a voucher with entries in one transaction
  app.post(
    "/api/vouchers/with-entries",
    requireAuth,
    requireNonPOS,
    validateRequest(createVoucherWithEntriesInput),
    async (req, res) => {
      const _t = Date.now();
      const _uid = req.user?.id;
      const _cid = req.session.currentCompanyId;
      logger.info("Voucher with-entries create started", {
        module: "vouchers",
        action: "createWithEntries",
        userId: _uid,
        companyId: _cid,
      });
      try {
        const { createdVoucher, createdEntries } = await createVoucherWithEntries(voucherWithEntriesCreateInput(req));

        const result = { voucher: createdVoucher, entries: createdEntries };

        // Fire-and-forget intercompany notification check (Payment/Receipt only)
        triggerIntercompanyNotifications(
          getSessionCompanyId(req),
          createdVoucher.id,
          createdVoucher.voucherNumber,
          createdVoucher.voucherDate,
          createdVoucher.totalAmount || "0",
          createdVoucher.description,
          createdEntries.map((e) => e.ledgerAccountId),
          createdVoucher.voucherType
        ).catch(() => {
          // Notifications are best-effort; the voucher is already posted.
        });

        // Fire-and-forget: auto-rerun FIFO allocation for any Loans accounts touched
        autoReallocateLoansAccounts(
          getSessionCompanyId(req),
          createdEntries.map((e) => e.ledgerAccountId)
        ).catch(() => {
          // Fire-and-forget FIFO re-allocation; it re-runs on the next posting.
        });

        logger.info("Voucher with-entries create succeeded", {
          module: "vouchers",
          action: "createWithEntries",
          userId: _uid,
          companyId: _cid,
          voucherId: createdVoucher.id,
          durationMs: Date.now() - _t,
        });
        notifyErpCommitted(
          createdVoucher.optional ? "ERP_VOUCHER_CREATED" : "ERP_VOUCHER_POSTED",
          req.session.currentCompanyId,
          "voucher",
          createdVoucher.id,
          req.session.userId,
          createdVoucher.voucherNumber,
          createdVoucher.optional ? "ERP voucher created" : "ERP voucher posted"
        );
        res.json(result);
      } catch (error: unknown) {
        if (sendRequestRefusal(res, error)) return;
        logger.error("Voucher with-entries create failed", {
          module: "vouchers",
          action: "createWithEntries",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error,
        });
        if (error instanceof PostingValidationError) {
          return res.status(400).json({ message: error.message, code: error.code });
        }
        res.status(errorStatus(error)).json(errorBody(error));
      }
    }
  );

  // Create Payment or Receipt voucher with all entries in one batch
}
