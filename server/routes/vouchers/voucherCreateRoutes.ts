import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { assertApprovedZmwVoucherRate } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import { infrastructurePostingIdentity } from "../../services/accounting/infrastructureVoucherIdentity";
import type { Express, Request } from "express";
import { errorBody, getErrorMessage, errorStatus } from "../../lib/httpHandlers";
import { storage } from "../../storage";
import { logger } from "../../lib/logger";
import { requireAuth, requireNonPOS } from "../../auth";
import { getCurrentExchangeRate } from "../helpers/_helpers";
import { triggerIntercompanyNotifications } from "../intercompany-notification/intercompanyNotificationRoutes";
import { notifyErpCommitted } from "../../lib/erpLifecycleNotifications";
import { autoReallocateLoansAccounts } from "../../lib/transporterAllocation";
import { type InsertVoucher } from "@shared/schema";

import Decimal from "decimal.js";
import { PostingValidationError } from "../../services/accounting/centralPostingEngine";
import { stockVoucherTypeRefusal } from "../../services/accounting/stockVoucherTypes";
import {
  createVoucherWithEntries,
  type VoucherWithEntriesCreateInput,
} from "../../services/accounting/voucher/voucherWithEntriesCreate";
import { RequestRefusal, sendRequestRefusal } from "../../lib/requestRefusal";
import {
  erpRequestSourceId,
  sessionPostingActor,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import {
  validateManualVoucherEntryAmounts,
  type ValidatedManualVoucherTotals,
} from "../../services/accounting/manualVoucherEntryValidation";
import { validateRequest } from "../../lib/validateRequest";
import { createVoucherInput, createVoucherWithEntriesInput } from "./voucherCreateRoutesSchemas";
import { apiError } from "@shared/i18n/serverMessages";
import { getSessionCompanyId } from "../../lib/requestContext";
import { defined } from "@shared/defined";

// A standalone voucher's total_amount is always historical USD, including when
// its user-facing header is entered in Kwacha.
function historicalVoucherBaseTotal(totalAmount: string, headerCurrency: string, approvedHeaderRate: string | null) {
  return headerCurrency === "ZMW"
    ? new Decimal(totalAmount)
        .div(new Decimal(defined(approvedHeaderRate, "approved ZMW voucher rate")))
        .toDecimalPlaces(6)
        .toFixed(6)
    : totalAmount;
}

// The header rate stored on the voucher: the approved Kwacha rate, else the company's current rate.
function storedHeaderRate(headerCurrency: string, approvedHeaderRate: string | null, exchangeRate: unknown) {
  if (headerCurrency === "ZMW") return approvedHeaderRate ?? undefined;
  return exchangeRate == null ? undefined : String(exchangeRate);
}

/**
 * After saving a journal voucher, if it has a customer entry + a ledger account entry,
 * look for order charges linked to that ledger account for that customer.
 * If exactly one charge is found, update its amount and recalculate the order totals.
 */

export function registerVoucherCreateRoutes(app: Express) {
  app.post("/api/vouchers", requireAuth, validateRequest(createVoucherInput), async (req, res) => {
    try {
      const isPOS = hasRolePermission(req.user?.role, "pos.terminal");
      const voucherType = req.body.voucherType;
      if (isPOS && voucherType !== "StockTransfer" && voucherType !== "Stock Transfer" && voucherType !== "Transfer") {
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
        return res.status(400).json({ message: "No company selected" });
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
      const textField = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);
      const exchangeRate = await getCurrentExchangeRate(companyId);
      const headerCurrency =
        typeof req.body.currency === "string" && /^[A-Z]{3}$/.test(req.body.currency) ? req.body.currency : "USD";
      const approvedHeaderRate = await assertApprovedZmwVoucherRate(
        companyId,
        String(req.body.voucherDate),
        headerCurrency,
        req.body.exchangeRate
      );
      const historicalBaseTotal = historicalVoucherBaseTotal(totalAmount, headerCurrency, approvedHeaderRate);
      const voucher = await storage.createVoucher({
        companyId,
        voucherNumber: String(req.body.voucherNumber),
        // insertVoucherSchema's enum omits types this route legitimately
        // receives (StockTransfer/Transfer from POS, Production, Mixed).
        voucherType: String(voucherType) as InsertVoucher["voucherType"],
        voucherDate: String(req.body.voucherDate),
        totalAmount: historicalBaseTotal,
        description: textField(req.body.description),
        optional: req.body.optional ?? false,
        currency: headerCurrency,
        locationId: Number.isInteger(req.body.locationId) ? req.body.locationId : undefined,
        locationName: textField(req.body.locationName),
        effectiveDate: textField(req.body.effectiveDate) ?? null,
        exchangeRate: storedHeaderRate(headerCurrency, approvedHeaderRate, exchangeRate),
        sourceModule: "ERP",
        postingSource: infrastructurePostingIdentity(
          "manual-voucher",
          `${companyId}:${req.body.voucherNumber}`,
          "create"
        ),
      });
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

/**
 * Parse and pre-check POST /api/vouchers/with-entries into the service input. A refusal
 * is thrown as RequestRefusal with the status and body the route always sent.
 */
function voucherWithEntriesCreateInput(req: Request): VoucherWithEntriesCreateInput {
  const { voucher, entries } = req.body;
  // Wave 12: stock adjustment types come only from POST /api/stock-adjustments.
  const stockTypeRefusal = stockVoucherTypeRefusal(voucher?.voucherType);
  if (stockTypeRefusal) throw new RequestRefusal(stockTypeRefusal.status, stockTypeRefusal.body);
  const companyId = req.session.currentCompanyId;
  if (!companyId) throw new RequestRefusal(400, { message: "No company selected" });
  if (!voucher || !entries || !Array.isArray(entries) || entries.length === 0) {
    throw new RequestRefusal(400, { message: "Voucher and entries are required" });
  }
  // Payloads the central engine does not take land here, so apply its
  // amount rules: exact decimal balance, no negative or both-sided lines.
  let validatedTotals: ValidatedManualVoucherTotals;
  try {
    validatedTotals = validateManualVoucherEntryAmounts(entries, { optional: voucher.optional === true });
  } catch (validationError: unknown) {
    if (validationError instanceof PostingValidationError) {
      throw new RequestRefusal(400, { message: validationError.message, code: validationError.code });
    }
    throw validationError;
  }
  const idempotencyHeader = String(req.get("X-Idempotency-Key") ?? "").trim();
  return {
    companyId,
    user: { userId: String(req.session.userId), username: req.session.username || "unknown" },
    actor: sessionPostingActor(req, "Voucher with entries"),
    sourceId: `${companyId}:${idempotencyHeader || String(voucher.voucherNumber ?? "") || erpRequestSourceId(req)}`,
    idempotencyKey: idempotencyHeader || null,
    voucher,
    entries,
    validatedTotals,
  };
}
