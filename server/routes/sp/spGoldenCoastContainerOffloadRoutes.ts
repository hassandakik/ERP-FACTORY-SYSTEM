import type { Express, Request, Response } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { spContainers, spOffloadCharges, spOffloads, spStockMovements } from "@shared/schema";
import { requireAuth } from "../../auth";
import { db, type DbTransaction } from "../../db";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { resultRows } from "../../lib/queryResult";
import { privilegedMutationRateLimit, privilegedReadRateLimit } from "../../middleware/privilegedEndpointSecurity";
import { postBalancedVoucherTx } from "../../services/accounting/centralPostingEngine";
import {
  GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE,
  GOLDEN_COAST_PHASE8_SOURCE_TYPE,
  buildGoldenCoastPhase8OffloadPosting,
  parseGoldenCoastPhase8OffloadInput,
  planGoldenCoastPhase8Offload,
  resolveGoldenCoastChargeFunding,
} from "../../services/accounting/golden-coast-container-offload/goldenCoastContainerOffload";
import { adjustSpInventoryAtomic, respondToSpInventoryIntegrityError } from "../../services/sp/spInventoryIntegrity";
import { completeGoldenCoastOffloadTx } from "../../services/sp/offload-suspended-sales/restoreGoldenCoastOffloadSalesTx";
import { requireGoldenCoastModule } from "./requireGoldenCoastCompany";
import { handleFreshStartExcelImport } from "./spGoldenCoastFreshStartImportRoute";
import type { GoldenCoastPhase8FreshStartGuards } from "../../services/sp/freshStartContainerGuards";
import { authorizeGoldenCoastParent } from "./goldenCoastParentScope";
import { actorFromRequest } from "./spGoldenCoastRouteSupport";
import {
  GoldenCoastPhase8RouteError,
  postingDependencies,
  respondKnownError,
  type PersistedPostingResult,
} from "../../services/sp/spGoldenCoastSupport";
import {
  PHASE8_MAX_CHARGES,
  assertPhase8Ready,
  phase8RequestBudget,
  resolveRoleAccounts,
  validateFundingAccount,
  validateLocation,
  validateStockItems,
} from "../../services/sp/spGoldenCoastContainerOffloadValidateFundingAccount";
import { handleReadiness, loadFundedContainer } from "./loadFundedContainer";
import { handleCreateContainer } from "./handleCreateContainer";
import { validateRequest } from "../../lib/validateRequest";
import {
  phase8CreateContainerInput,
  phase8FreshStartImportInput,
  phase8OffloadInput,
} from "./golden-coast-container-offload/spGoldenCoastContainerOffloadRequestSchemas";
import type { CentralPostingRequest } from "../../services/accounting/centralPostingEngineHelpers";

/** The movements of an offload already posted by this very request; any other request is refused. */
async function replayedOffloadMovementsTx(
  tx: DbTransaction,
  existingOffload: typeof spOffloads.$inferSelect,
  selectedCompany: number,
  postingRequest: CentralPostingRequest
) {
  if (!existingOffload.voucherIdStock) {
    throw new GoldenCoastPhase8RouteError(
      "Existing offload has no Phase 8 voucher link",
      "GC_PHASE8_IDEMPOTENCY_CORRUPT",
      409
    );
  }
  const marker = await tx.execute(sql`
          SELECT source_id
          FROM accounting_posting_requests
          WHERE company_id = ${selectedCompany}
            AND voucher_id = ${existingOffload.voucherIdStock}
            AND source_type = ${GOLDEN_COAST_PHASE8_SOURCE_TYPE}
          LIMIT 2
        `);
  const markers = resultRows(marker);
  const hasContainerAlreadyOffloadedUnder = () =>
    markers.length !== 1 || String(markers[0].source_id ?? "") !== postingRequest.source.sourceId;
  if (hasContainerAlreadyOffloadedUnder()) {
    throw new GoldenCoastPhase8RouteError(
      "Container is already offloaded under a different request or payload",
      "GC_PHASE8_IDEMPOTENCY_CONFLICT",
      409
    );
  }
  return await tx
    .select()
    .from(spStockMovements)
    .where(and(eq(spStockMovements.companyId, selectedCompany), eq(spStockMovements.offloadId, existingOffload.id)))
    .orderBy(asc(spStockMovements.id));
}

async function handleOffload(req: Request, res: Response): Promise<void> {
  let companyId: number | null = null;
  try {
    companyId = await requireGoldenCoastModule(req, res);
    if (!companyId) return;
    const selectedCompany = companyId;
    const offloadInput = parseGoldenCoastPhase8OffloadInput({
      companyId: selectedCompany,
      body: req.body,
      maxCharges: PHASE8_MAX_CHARGES,
    });
    const actor = actorFromRequest(req);

    const result = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`golden-coast-phase8:${selectedCompany}`}))`);
      await assertPhase8Ready(tx, selectedCompany);
      const accounts = await resolveRoleAccounts(tx, selectedCompany);
      await validateLocation(tx, selectedCompany, offloadInput.locationId);
      const funded = await loadFundedContainer(tx, selectedCompany, offloadInput.containerId, accounts);
      for (const { account } of resolveGoldenCoastChargeFunding(offloadInput, funded)) {
        await validateFundingAccount(tx, selectedCompany, account, "offload-charge");
      }
      const plan = planGoldenCoastPhase8Offload({ offload: offloadInput, funded });
      const postingRequest = buildGoldenCoastPhase8OffloadPosting({
        offload: offloadInput,
        funded,
        plan,
        accounts,
        actor,
      });

      const activeOffloads = await tx
        .select()
        .from(spOffloads)
        .where(
          and(
            eq(spOffloads.companyId, selectedCompany),
            eq(spOffloads.containerId, offloadInput.containerId),
            sql`NOT EXISTS (SELECT 1 FROM sp_offload_reversals r
            WHERE r.company_id = ${spOffloads.companyId} AND r.offload_id = ${spOffloads.id})`
          )
        )
        .limit(2);
      if (activeOffloads.length > 1) {
        throw new GoldenCoastPhase8RouteError(
          "Multiple active offloads exist for this container",
          "GC_PHASE8_IDEMPOTENCY_CORRUPT",
          409
        );
      }
      const [existingOffload] = activeOffloads;
      if (existingOffload) {
        const movements = await replayedOffloadMovementsTx(tx, existingOffload, selectedCompany, postingRequest);
        return { offload: existingOffload, movements, plan, replayed: true };
      }

      const [openContainer] = await tx
        .select({ status: spContainers.status })
        .from(spContainers)
        .where(and(eq(spContainers.companyId, selectedCompany), eq(spContainers.id, offloadInput.containerId)));
      if (openContainer?.status !== "open") {
        throw new GoldenCoastPhase8RouteError(
          "Container must be open before offloading",
          "GC_PHASE8_IDEMPOTENCY_CONFLICT",
          409
        );
      }
      const posted = (await postBalancedVoucherTx(tx, postingRequest, postingDependencies)) as PersistedPostingResult;
      if (posted.replayed) {
        throw new GoldenCoastPhase8RouteError(
          "Phase 8 offload replay exists without its offload source document",
          "GC_PHASE8_IDEMPOTENCY_CORRUPT",
          409
        );
      }
      const [offload] = await tx
        .insert(spOffloads)
        .values({
          companyId: selectedCompany,
          containerId: offloadInput.containerId,
          offloadDate: offloadInput.offloadDate,
          totalQty: plan.totalQty,
          totalBaseCostUsd: plan.goodsCostUsd,
          totalLandedCostUsd: plan.actualChargesUsd,
          totalFinalCostUsd: plan.totalFinalCostUsd,
          voucherIdReversal: null,
          voucherIdStock: Number(posted.voucher.id),
        })
        .returning();
      if (offloadInput.charges.length > 0) {
        await tx.insert(spOffloadCharges).values(
          offloadInput.charges.map((charge) => ({
            offloadId: offload.id,
            companyId: selectedCompany,
            chargeType: charge.chargeType,
            description: charge.description,
            amountUsd: charge.amountUsd,
            creditLedgerAccountId: charge.fundingAccount?.kind === "ledger" ? charge.fundingAccount.id : null,
            creditBankAccountId: charge.fundingAccount?.kind === "bank" ? charge.fundingAccount.id : null,
          }))
        );
      }

      const movementRows = [];
      for (const line of plan.lines) {
        if (line.containerLineId == null) {
          throw new GoldenCoastPhase8RouteError(
            "Funded container line is missing its source row identity",
            "GC_PHASE8_FUNDING_CORRUPT",
            409
          );
        }
        const [movement] = await tx
          .insert(spStockMovements)
          .values({
            companyId: selectedCompany,
            containerId: offloadInput.containerId,
            offloadId: offload.id,
            containerLineId: line.containerLineId,
            sourceType: GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE,
            articleCode: line.articleCode,
            description: line.description,
            stockItemId: line.stockItemId,
            locationId: offloadInput.locationId,
            qtyIn: line.qty,
            qtyRemaining: line.qty,
            baseUnitCostUsd: line.baseUnitCostUsd,
            landedUnitCostUsd: line.landedUnitCostUsd,
            finalUnitCostUsd: line.finalUnitCostUsd,
          })
          .returning();
        movementRows.push(movement);
        await adjustSpInventoryAtomic(tx, {
          companyId: selectedCompany,
          locationId: offloadInput.locationId,
          stockItemId: line.stockItemId,
          deltaQty: Number(line.qty),
          incomingRate: Number(line.finalUnitCostUsd),
          context: `Golden Coast Phase 8 offload #${offload.id}`,
          sourceVoucherType: GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE,
          sourceVoucherId: Number(posted.voucher.id),
        });
      }
      const restoredSales = await completeGoldenCoastOffloadTx(tx, {
        companyId: selectedCompany,
        containerId: offloadInput.containerId,
        actor,
      });
      return { offload, movements: movementRows, posting: posted, plan, restoredSales, replayed: false };
    });
    res.json(result);
  } catch (error) {
    if (respondToSpInventoryIntegrityError(res, error)) return;
    if (respondKnownError(res, error)) return;
    logger.error("Golden Coast Phase 8 offload failed", { companyId, error });
    sendHttpError(res, error);
  }
}

const freshStartGuards: GoldenCoastPhase8FreshStartGuards = {
  assertPhase8Ready,
  resolveRoleAccounts,
  validateStockItems,
};

export function registerSpGoldenCoastPhase8ContainerOffloadRoutes(app: Express): void {
  app.get(
    "/api/sp/golden-coast/phase8/container-offload/readiness",
    privilegedReadRateLimit,
    requireAuth,
    (req, res) => void handleReadiness(req, res)
  );
  app.post(
    "/api/sp/golden-coast/phase8/containers",
    privilegedMutationRateLimit,
    phase8RequestBudget,
    requireAuth,
    validateRequest(phase8CreateContainerInput),
    (req, res) => void handleCreateContainer(req, res)
  );
  app.post(
    "/api/sp/golden-coast/phase8/containers/import-excel",
    privilegedMutationRateLimit,
    phase8RequestBudget,
    requireAuth,
    validateRequest(phase8FreshStartImportInput),
    (req, res) => void handleFreshStartExcelImport(req, res, freshStartGuards)
  );
  app.post(
    "/api/sp/golden-coast/phase8/offload",
    privilegedMutationRateLimit,
    phase8RequestBudget,
    requireAuth,
    validateRequest(phase8OffloadInput),
    authorizeGoldenCoastParent,
    (req, res) => void handleOffload(req, res)
  );
}
