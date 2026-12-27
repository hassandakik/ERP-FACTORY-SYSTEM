// Extracted from ./spGoldenCoastPosSaleRoutes.ts
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { releaseDebtEnglish } from "../../../i18n/finalCloseoutEnglish";
import { postBalancedVoucherTx } from "../../../services/accounting/centralPostingEngine";
import {
  buildGoldenCoastPhase5SalePostings,
  goldenCoastPhase5SaleDigest,
  parseGoldenCoastPhase5SaleInput,
  planGoldenCoastPhase5Sale,
} from "../../../services/accounting/golden-coast-pos-sale/goldenCoastPosSale";
import {
  buildGoldenCoastPhase6SpecialLocationDeductionPosting,
  planGoldenCoastPhase6SpecialLocationDeduction,
} from "../../../services/accounting/golden-coast/goldenCoastSpecialLocationDeduction";
import { adjustSpInventoryAtomic } from "../../../services/sp/spInventoryIntegrity";
import { getCurrentExchangeRate } from "../../../services/helpers/exchangeRateHelpers";
import { GOLDEN_COAST_CUTOVER_DATE } from "../../../services/accounting/golden-coast/goldenCoastCutoverFifo";
import { postGoldenCoastAutomaticHadiCollectionTx } from "../../../services/sp/golden-coast-pos-sale-registration/goldenCoastAutoHadi";
import { isGoldenCoastCompany } from "../../../services/sp/golden-coast-cutover-fifo/spGoldenCoastCutoverFifoHelpers";
import {
  GoldenCoastPhase6RouteError,
  PHASE6_MAX_SALE_LINES,
  ensureCurrentInventoryLots,
  lockFifoLots,
  postingDependencies,
  resolvePhase6Accounts,
  resolveSpecialLocationConfig,
  type PersistedPostingResult,
} from "../../../services/sp/golden-coast-pos-sale-registration/ensureCurrentInventoryLots";
import {
  consumeFifoLot,
  findReplayedSale,
  preDeductionPlan,
  saleRevenueUsd,
} from "./spGoldenCoastPosSaleRoutesHandleReadiness";

export async function postGoldenCoastPosSale(
  companyId: number | null,
  res: Response,
  req: Request,
  userId: string | undefined
) {
  if (!companyId) return { done: true as const, value: undefined };
  const selectedCompany = companyId;
  if (!(await isGoldenCoastCompany(db, selectedCompany))) {
    res.status(409).json({
      code: "GC_PHASE6_NOT_CONFIGURED",
      message: releaseDebtEnglish("Golden Coast account setup is not configured."),
    });
    return { done: true as const, value: undefined };
  }

  const sale = parseGoldenCoastPhase5SaleInput({
    companyId: selectedCompany,
    body: req.body,
    maxLines: PHASE6_MAX_SALE_LINES,
  });
  const exchangeRate = await getCurrentExchangeRate(selectedCompany);
  const revenueUsd = saleRevenueUsd(sale);
  const actor = {
    userId: userId ?? null,
    username: req.session.username || "unknown",
    reason: "Golden Coast Phase 6 POS sale with automatic HADI collection",
  };

  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase6-sale:${selectedCompany}:${sale.clientRequestId}`}))`
    );
    if (!(await isGoldenCoastCompany(tx, selectedCompany))) {
      throw new GoldenCoastPhase6RouteError(
        "Golden Coast account setup is not configured",
        "GC_PHASE6_NOT_CONFIGURED",
        409
      );
    }
    const specialConfig = await resolveSpecialLocationConfig(tx, selectedCompany, sale.locationId);
    const accounts = await resolvePhase6Accounts(tx, selectedCompany);
    if ((req.body as Record<string, unknown> | undefined)?.saleSideAccount != null) {
      throw new GoldenCoastPhase6RouteError(
        "saleSideAccount overrides are retired for Golden Coast",
        "GC_PHASE6_SALE_SIDE_OVERRIDE_RETIRED"
      );
    }
    const saleSideAccount = { kind: "ledger" as const, id: accounts.gcSalesCashAccountId };
    const saleDigest = goldenCoastPhase5SaleDigest({ sale, saleSideAccount });
    const expectedDeduction = preDeductionPlan(sale, specialConfig.deductionPerQtyUsd);
    const replayed = await findReplayedSale({
      tx,
      companyId: selectedCompany,
      sale,
      saleDigest,
      deductionPlan: expectedDeduction,
    });
    if (replayed) {
      const automaticHadiCollection =
        sale.saleDate >= GOLDEN_COAST_CUTOVER_DATE
          ? await postGoldenCoastAutomaticHadiCollectionTx({
              tx,
              companyId: selectedCompany,
              gcSalesCashAccountId: accounts.gcSalesCashAccountId,
              saleDate: sale.saleDate,
              amountUsd: revenueUsd,
              clientRequestId: sale.clientRequestId,
              actor,
            })
          : null;
      const resolveAutomaticHadiCollectionPostings = () =>
        automaticHadiCollection
          ? automaticHadiCollection.postings.map((item) => ({
              role: `hadi_collection_${item.role}`,
              voucher: item.voucher,
              entries: item.entries,
            }))
          : [];
      const postings = [...replayed, ...resolveAutomaticHadiCollectionPostings()];
      return {
        replayed: true as const,
        postings,
        plan: null,
        deductionPlan: expectedDeduction,
        automaticHadiCollection,
      };
    }
    const stockItemIds = [...new Set(sale.lines.map((line) => line.stockItemId))];
    let lots = await lockFifoLots(tx, selectedCompany, sale.locationId, stockItemIds);
    await ensureCurrentInventoryLots(tx, selectedCompany, sale.locationId, stockItemIds, lots);
    lots = await lockFifoLots(tx, selectedCompany, sale.locationId, stockItemIds);
    const plan = planGoldenCoastPhase5Sale({ sale, lots });
    const deductionPlan = planGoldenCoastPhase6SpecialLocationDeduction({
      salePlan: plan,
      deductionPerQtyUsd: specialConfig.deductionPerQtyUsd,
    });

    for (const allocation of plan.allocations) {
      await consumeFifoLot(tx, selectedCompany, allocation);
      await adjustSpInventoryAtomic(tx, {
        companyId: selectedCompany,
        locationId: allocation.locationId,
        stockItemId: allocation.stockItemId,
        deltaQty: -Number(allocation.qty),
        context: `Golden Coast Phase 6 sale ${sale.clientRequestId} from FIFO lot #${allocation.lotId}`,
        sourceVoucherType: "GC_PHASE6_SALE",
      });
    }

    const batch = buildGoldenCoastPhase5SalePostings({
      plan,
      accounts,
      saleSideAccount,
      saleDigest,
      exchangeRate: exchangeRate != null ? String(exchangeRate) : null,
      actor,
    });

    const postings: Array<{
      role: string;
      voucher: PersistedPostingResult["voucher"];
      entries: PersistedPostingResult["entries"];
    }> = [];
    for (const item of batch.postings) {
      const posted = (await postBalancedVoucherTx(tx, item.request, postingDependencies)) as PersistedPostingResult;
      if (posted.replayed) {
        throw new GoldenCoastPhase6RouteError(
          `Golden Coast sale ${sale.clientRequestId} ${item.role} voucher was already posted`,
          "GC_PHASE6_IDEMPOTENCY_INCONSISTENT",
          409
        );
      }
      postings.push({ role: item.role, voucher: posted.voucher, entries: posted.entries });
    }
    if (deductionPlan) {
      const resolveActor = () => ({
        userId: userId ?? null,
        username: req.session.username || "unknown",
        reason: "Golden Coast special-location deduction",
      });
      const resolveExchangeRate = () => (exchangeRate != null ? String(exchangeRate) : null);
      const deductionRequest = buildGoldenCoastPhase6SpecialLocationDeductionPosting({
        plan: deductionPlan,
        gcSalesCashAccountId: accounts.gcSalesCashAccountId,
        hassanSavingsAccountId: accounts.hassanSavingsAccountId,
        saleDigest,
        exchangeRate: resolveExchangeRate(),
        actor: resolveActor(),
      });
      const posted = (await postBalancedVoucherTx(tx, deductionRequest, postingDependencies)) as PersistedPostingResult;
      if (posted.replayed) {
        throw new GoldenCoastPhase6RouteError(
          `Golden Coast sale ${sale.clientRequestId} special deduction was already posted`,
          "GC_PHASE6_IDEMPOTENCY_INCONSISTENT",
          409
        );
      }
      postings.push({ role: "special_deduction", voucher: posted.voucher, entries: posted.entries });
    }
    const automaticHadiCollection =
      sale.saleDate >= GOLDEN_COAST_CUTOVER_DATE
        ? await postGoldenCoastAutomaticHadiCollectionTx({
            tx,
            companyId: selectedCompany,
            gcSalesCashAccountId: accounts.gcSalesCashAccountId,
            saleDate: sale.saleDate,
            amountUsd: plan.revenueUsd,
            clientRequestId: sale.clientRequestId,
            actor,
          })
        : null;
    if (automaticHadiCollection) {
      postings.push(
        ...automaticHadiCollection.postings.map((item) => ({
          role: `hadi_collection_${item.role}`,
          voucher: item.voucher,
          entries: item.entries,
        }))
      );
    }

    return { replayed: false as const, postings, plan, deductionPlan, automaticHadiCollection };
  });
  return { done: false as const, selectedCompany, sale, revenueUsd, result };
}
