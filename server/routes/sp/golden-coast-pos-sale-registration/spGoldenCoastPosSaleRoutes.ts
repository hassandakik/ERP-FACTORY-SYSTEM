import type { Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { PostingValidationError } from "../../../services/accounting/centralPostingEngine";
import { GoldenCoastPhase5SaleError } from "../../../services/accounting/golden-coast-pos-sale/goldenCoastPosSale";
import { GoldenCoastPhase6DeductionError } from "../../../services/accounting/golden-coast/goldenCoastSpecialLocationDeduction";
import { GoldenCoastPhase7TransferError } from "../../../services/accounting/golden-coast-hadi-transfer/goldenCoastHadiTransfer";
import { respondToSpInventoryIntegrityError } from "../../../services/sp/spInventoryIntegrity";
import { GoldenCoastPhase6AutoHadiError } from "./goldenCoastAutoHadi";
import { requireSpCompany } from "../spHelpers";
import { GoldenCoastPhase6RouteError } from "./ensureCurrentInventoryLots";
import { postGoldenCoastPosSale } from "./postGoldenCoastPosSale";
export { PHASE6_READINESS_PATH, PHASE6_SALE_PATH, phase6RequestBudget } from "./ensureCurrentInventoryLots";
export { handleReadiness } from "./spGoldenCoastPosSaleRoutesHandleReadiness";

export async function handlePostSale(req: Request, res: Response): Promise<void> {
  const startedAt = Date.now();
  let companyId: number | null = null;
  const userId = req.session.userId;
  try {
    companyId = await requireSpCompany(req, res);
    const goldenCoastPosSaleResult = await postGoldenCoastPosSale(companyId, res, req, userId);
    if (goldenCoastPosSaleResult.done) return goldenCoastPosSaleResult.value;
    const { selectedCompany, sale, revenueUsd, result } = goldenCoastPosSaleResult;
    function logSettlement() {
      logger.info("Golden Coast Phase 6 POS sale posted", {
        module: "golden-coast-phase6",
        companyId: selectedCompany,
        userId,
        clientRequestId: sale.clientRequestId,
        locationId: sale.locationId,
        replayed: result.replayed,
        voucherIds: result.postings.map((item) => item.voucher.id),
        deductionUsd: result.deductionPlan?.deductionUsd ?? "0.00",
        automaticHadiCompanyId: result.automaticHadiCollection?.pair.hadiCompanyId ?? null,
        automaticHadiCashAccount: result.automaticHadiCollection?.hadiCashAccount ?? null,
        automaticHadiReplayed: result.automaticHadiCollection?.replayed ?? false,
        durationMs: Date.now() - startedAt,
      });
    }

    logSettlement();

    const sendPartnerResponse = () => {
      res.json({
        clientRequestId: sale.clientRequestId,
        locationId: sale.locationId,
        replayed: result.replayed,
        revenueUsd: result.plan?.revenueUsd ?? revenueUsd,
        cogsUsd: result.plan?.cogsUsd ?? null,
        grossProfitUsd: result.plan?.grossProfitUsd ?? null,
        specialLocationDeductionUsd: result.deductionPlan?.deductionUsd ?? "0.00",
        deductionPerQtyUsd: result.deductionPlan?.deductionPerQtyUsd ?? "0.0000",
        automaticHadiCollection: result.automaticHadiCollection
          ? {
              replayed: result.automaticHadiCollection.replayed,
              hadiCompanyId: result.automaticHadiCollection.pair.hadiCompanyId,
              amountUsd: result.automaticHadiCollection.transfer.amountUsd,
              hadiCashAccount: result.automaticHadiCollection.hadiCashAccount,
            }
          : null,
        lines: result.plan?.lines ?? null,
        allocations: result.plan?.allocations ?? null,
        postings: result.postings.map((item) => ({ role: item.role, voucher: item.voucher, entries: item.entries })),
      });
    };
    sendPartnerResponse();
  } catch (error: unknown) {
    logger.error("Golden Coast Phase 6 POS sale failed", {
      module: "golden-coast-phase6",
      companyId,
      userId,
      durationMs: Date.now() - startedAt,
      error,
    });
    const handlePartnerError = () => {
      if (error instanceof GoldenCoastPhase6RouteError) {
        res.status(error.status).json({ code: error.code, message: error.message });
        return { value: undefined };
      }
      if (error instanceof GoldenCoastPhase6AutoHadiError) {
        res.status(error.status).json({ code: error.code, message: error.message });
        return { value: undefined };
      }
      if (error instanceof GoldenCoastPhase7TransferError) {
        const conflictCodes = new Set(["GC_PHASE7_REMITTANCE_EXCEEDS_COLLECTIONS", "GC_PHASE7_SCOPE_INVALID"]);
        res.status(conflictCodes.has(error.code) ? 409 : 400).json({ code: error.code, message: error.message });
        return { value: undefined };
      }
      if (error instanceof GoldenCoastPhase6DeductionError) {
        res
          .status(error.code === "GC_PHASE6_DEDUCTION_INVALID" ? 400 : 409)
          .json({ code: error.code, message: error.message });
        return { value: undefined };
      }
      if (error instanceof GoldenCoastPhase5SaleError) {
        respondWithSettlementError(error, res);
        return { value: undefined };
      }
      return null;
    };
    const handlePartnerErrorResult = handlePartnerError();
    if (handlePartnerErrorResult) return handlePartnerErrorResult.value;
    if (respondToSpInventoryIntegrityError(res, error)) return;
    if (error instanceof PostingValidationError) {
      respondWithPostingError(res, error);
      return;
    }
    res.status(500).json({ message: getErrorMessage(error) });
  }
}

function respondWithPostingError(res: Response, error: PostingValidationError) {
  res
    .status(error.code === "POSTING_IDEMPOTENCY_CORRUPT" ? 409 : 400)
    .json({ code: error.code, message: error.message });
}

function respondWithSettlementError(error: GoldenCoastPhase5SaleError, res: Response) {
  const status = error.code === "GC_PHASE5_INPUT_INVALID" ? 400 : 409;
  res.status(status).json({ code: error.code, message: error.message });
}
