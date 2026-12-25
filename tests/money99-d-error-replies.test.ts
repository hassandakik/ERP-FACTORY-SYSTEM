/** Which status and message each kind of refusal reaches the user with. */
import type { Response } from "express";
import { describe, expect, it } from "vitest";

import { sendFailure as sendTripChargeFailure } from "../server/routes/factory/customer-orders/loading-dispatch-financial-charge/loadingDispatchFinancialChargeRoutesHelpers";
import { chargeErrorResponse } from "../server/routes/factory/customer-orders/order-charges/registerOrderChargeCreateRoutes";
import { sendFailure as sendPressingFailure } from "../server/routes/factory/factoryPressingConfirmationRoutesReceipt";
import { requireValidBatchSourceDeleteInput } from "../server/routes/factory/raw-stock/batchSourceDeleteInputGuard";
import { postOffloadHistoricalReplayMiddleware } from "../server/routes/factory/raw-stock/postOffloadHistoricalReplayMiddleware";
import { requirePostOffloadImpactPreview } from "../server/routes/factory/raw-stock/postOffloadImpactPreviewMiddleware";
import { failSyncVoucher } from "../server/routes/containers/accounting/sync-voucherSteps";
import { sendError as sendTradingError } from "../server/routes/import/registerTradingStockPreview";
import { respondKnownError } from "../server/routes/sp/golden-coast-equity-sales-cash-settlement/spGoldenCoastEquitySalesCashSettlementRoutesHelpers";
import { sendStockItemDeleteError } from "../server/routes/stock/transfer-adj/stockItemDeletion";
import { validateMirrorPosting, fail as failMirrorPosting } from "../server/routes/vouchers/intercompanyVoucherInput";
import { PostingValidationError } from "../server/services/accounting/postingValidationError";
import { DispatchFinancialSourceError } from "../server/services/factory/DispatchFinancialSourceError";
import { PropertiesPurchasingRequired } from "../server/services/intercompany/propertiesPurchasingPolicy";
import { StockMappingError } from "../server/services/intercompany/VerifiedStockAssignment";
import { ActiveCompanyPermissionContextError } from "../server/services/security/activeCompanyPermissionContext";
import { repliedBy } from "./helpers/money99dReply";

const unbalanced = () => new PostingValidationError("VOUCHER_UNBALANCED", "Debits and credits differ");
const noTable = () => Object.assign(new Error('relation "x" does not exist'), { code: "42P01" });

type Case = [rule: string, reply: (res: Response) => unknown, status: number, body: object];

describe("a refusal keeps its own status, code and words", () => {
  it.each<Case>([
    [
      "a trip whose loading changed is a conflict",
      (res) => sendTripChargeFailure(res, new DispatchFinancialSourceError("LOADING_CHANGED", "The loading changed")),
      409,
      { code: "LOADING_CHANGED", message: "The loading changed" },
    ],
    [
      "trip charges without their tables are not available yet",
      (res) => sendTripChargeFailure(res, noTable()),
      503,
      { code: "TRIP_FINANCIAL_SCHEMA_PENDING" },
    ],
    [
      "a pressing scan without a company role is refused",
      (res) =>
        sendPressingFailure(
          res,
          new ActiveCompanyPermissionContextError("No role in this company", 403, "ACTIVE_COMPANY_ROLE_REQUIRED")
        ),
      403,
      { code: "ACTIVE_COMPANY_ROLE_REQUIRED", message: "No role in this company" },
    ],
    [
      "an unknown pressing failure asks for a retry with the same request",
      (res) => sendPressingFailure(res, new Error("socket closed")),
      500,
      {
        code: "PRESSING_CONFIRMATION_FAILED",
        message: "Could not confirm pressing. Please retry with the same request ID.",
      },
    ],
    [
      "an unbalanced equity settlement is the caller's error",
      (res) => respondKnownError(res, unbalanced()),
      400,
      { code: "VOUCHER_UNBALANCED", message: "Debits and credits differ" },
    ],
    [
      "an unbalanced order charge is the caller's error",
      (res) => chargeErrorResponse(res, unbalanced(), "charge"),
      400,
      { code: "VOUCHER_UNBALANCED", message: "Debits and credits differ" },
    ],
    [
      "a stock mapping conflict stops a container trade",
      (res) => sendTradingError(res, new StockMappingError("Two items share the code")),
      409,
      { code: "INTERCOMPANY_STOCK_MAPPING_CONFLICT", message: "Two items share the code" },
    ],
    [
      "an unknown trade failure says that nothing was imported",
      (res) => sendTradingError(res, new Error("socket closed")),
      500,
      {
        code: "INTERCOMPANY_INTERNAL_ERROR",
        message: "Container trading could not be completed. No partial import was committed.",
      },
    ],
    [
      "a company that buys through Properties cannot resync its own purchase",
      (res) => failSyncVoucher(res, new PropertiesPurchasingRequired("Buy through Properties")),
      409,
      { code: "PROPERTIES_PURCHASING_REQUIRED", message: "Buy through Properties" },
    ],
    [
      "an unknown stock item deletion failure is a server error",
      (res) => sendStockItemDeleteError(res, new Error("socket closed")),
      500,
      {},
    ],
  ])("%s", async (_rule, reply, status, body) => {
    const answered = await repliedBy((_req, res) => reply(res));
    expect(answered).toMatchObject({ status, body });
  });
});

describe("a guard in front of a money route", () => {
  it("lets a batch source deletion with both ids through and stops one without", async () => {
    const guard = (body: object) => repliedBy(requireValidBatchSourceDeleteInput, { method: "delete", body });
    expect(await guard({ batchId: 4, supplierId: 5 })).toMatchObject({ status: 299 });
    expect(await guard({ batchId: 4 })).toMatchObject({
      status: 400,
      body: { message: "batchId and supplierId are required" },
    });
  });

  it("asks for the impact preview only of a user in a company", async () => {
    const answered = await repliedBy(requirePostOffloadImpactPreview, {
      url: "/api/factory/containers/5/post-offload-charges",
      body: { impactPreviewVersion: 1 },
    });
    expect(answered).toMatchObject({ status: 400, body: { code: "POST_OFFLOAD_IMPACT_PREVIEW_CONTEXT_MISSING" } });
  });

  it("marks a saved charge for repair when the historical costs cannot be replayed", async () => {
    const answered = await repliedBy(
      (req, res) => {
        postOffloadHistoricalReplayMiddleware(req, res, () => undefined);
        res.json({ message: "Charge saved", chargeId: 7 });
      },
      { url: "/api/factory/containers/5/post-offload-charges" }
    );
    expect(answered.body).toMatchObject({
      message: "Charge saved. Historical supplier-priced production costs require repair.",
      historicalCostsRecalculated: false,
      historicalRepairRequired: true,
      historicalReplay: {
        status: "failed",
        containerId: 5,
        chargeId: 7,
        reason: "Post-offload replay context is missing company or container identity.",
      },
    });
  });

  it("posts no linked company payment until its scope is chosen", async () => {
    const answered = await repliedBy(
      (req, res) => {
        try {
          return res.json(validateMirrorPosting(req));
        } catch (error) {
          return failMirrorPosting(res, error);
        }
      },
      {
        body: {
          voucherType: "Payment",
          paymentAccountType: "ledger",
          paymentAccountId: 1,
          entries: [{ accountType: "ledger", accountId: 2, amount: "5" }],
        },
      }
    );
    expect(answered.body).toEqual({
      code: "IC_VOUCHER_INPUT",
      message: "Refresh the voucher and select a posting scope for the linked account.",
    });
  });
});
