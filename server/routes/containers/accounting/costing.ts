import { syncContainerTotals } from "./syncContainerTotals";
/**
 * containerAccountingRoutes: ContainerCosting endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import {
  assertLegacyPurchasingRepairAllowed,
  PropertiesPurchasingRequired,
} from "../../../services/intercompany/propertiesPurchasingPolicy";
import { db } from "../../../db";

import { requireAuth, requireRole, requireNonPOS } from "../../../auth";
import { purchaseOrders, vouchers } from "@shared/schema";
import { eq, and, inArray } from "drizzle-orm";
import { syncIntercoParentVoucher } from "../../../services/containers/containerHelpers";
import { toMoney } from "../../../lib/money";
import {
  retireVouchersTx,
  sessionRetirementActor,
} from "../../../services/accounting/voucher-retirement/voucherRetirement";
import { resyncPoVoucherCosting } from "./costingVoucherResync";
import {
  checkedParentCompany,
  containerNumbersAcrossCompanies,
  poExactAmounts,
  poFreightContext,
  resolveCompanyIdsToProcess,
  syncAllVouchersResponse,
} from "./costingHelpers";
import { emptyBody, emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { parentFreightOptions } from "./costingParentFreight";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

const syncAllVouchersInput = { query: emptyQuery, body: emptyBody } satisfies RequestSchemas;

export function registerContainerCostingRoutes(app: Express) {
  app.post(
    "/api/containers/sync-all-vouchers",
    requireAuth,
    requireNonPOS,
    requireRole("Admin", "Owner", "Developer"),
    validateRequest(syncAllVouchersInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        await assertLegacyPurchasingRepairAllowed([companyId]);
        const parentCompanyId = await checkedParentCompany();
        const companyIdsToProcess = await resolveCompanyIdsToProcess(companyId, parentCompanyId);

        await assertLegacyPurchasingRepairAllowed(companyIdsToProcess);

        // Fetch all POs for all relevant companies
        const allPos = await db
          .select()
          .from(purchaseOrders)
          .where(inArray(purchaseOrders.companyId, companyIdsToProcess));

        const containerNumberMap = await containerNumbersAcrossCompanies();

        const poCounts = {
          scannedPOs: 0,
          updatedLocalVouchers: 0,
          updatedParentVouchers: 0,
          updatedFreightVouchers: 0,
        };
        const skipped: string[] = [];
        const notFoundParentVouchers: string[] = [];
        const missingParentFreightAccount: string[] = [];
        const errors: string[] = [];

        for (const po of allPos) {
          poCounts.scannedPOs++;
          try {
            const { grossTotal, intercoTotal } = poExactAmounts(po);

            if (grossTotal.lte(0)) {
              skipped.push(`PO ${po.poNumber}: total is 0 — skipped`);
              continue;
            }

            const {
              poFreightPaidBy,
              poFreight,
              poFreightParentAccountId,
              hasParentFreight,
              hasOwnFreight,
              hasEmbeddedFreight,
              freightAccountId,
              cNum,
              isSameCompanyPo,
            } = poFreightContext(po, containerNumberMap, parentCompanyId);

            // ── Fix the local purchase voucher ────────────────────────────────
            // Expected total:
            //   parent-freight (with or without account) → grossTotal (child owes parent the full amount)
            //   own-embedded freight                     → grossTotal
            //   all other cases                          → intercoTotal (goods only)
            const expectedLocalTotal = localTotal(
              hasEmbeddedFreight,
              poFreightPaidBy,
              poFreight,
              grossTotal,
              intercoTotal
            );
            await resyncPoVoucherCosting({
              po,
              hasParentFreight,
              isSameCompanyPo,
              poFreightParentAccountId,
              poFreight,
              grossTotal,
              hasOwnFreight,
              freightAccountId,
              expectedLocalTotal,
              req,
              intercoTotal,
              cNum,
              poCounts,
            });

            // ── Fix the parent INTERCO-PARENT voucher ───────────────────────
            const applyParentCosting = async () => {
              if (parentCompanyId && po.companyId !== parentCompanyId) {
                const svResult = await syncIntercoParentVoucher(
                  db,
                  po.poNumber,
                  grossTotal,
                  cNum,
                  parentFreightOptions({ hasParentFreight, poFreight, poFreightParentAccountId }, po.companyId)
                );
                if (svResult.updated) {
                  poCounts.updatedParentVouchers++;
                } else if (!svResult.found) {
                  notFoundParentVouchers.push(`PO ${po.poNumber}: no INTERCO-PARENT voucher in parent company`);
                }
              }
            };
            await applyParentCosting();
            // ── Stale FREIGHT- voucher cleanup / missing parent freight account warning ──
            const freightVoucherNum = `FREIGHT-${cNum}-${po.poNumber}`;
            const applyParentFreight = async () => {
              if (poFreightPaidBy === "parent" && poFreight.gt(0) && !po.freightParentAccountId) {
                missingParentFreightAccount.push(
                  `PO ${po.poNumber}: freight set to parent-paid but no parent account configured`
                );
              }

              if (await retireFreight(req, po.companyId, freightVoucherNum, "stale-freight-voucher-sync"))
                poCounts.updatedFreightVouchers++;
              if (
                isSameCompanyPo &&
                poFreightPaidBy === "parent" &&
                (await retireFreight(
                  req,
                  po.companyId,
                  `PARENT-FREIGHT-${po.poNumber}`,
                  "stale-parent-freight-journal-sync"
                ))
              ) {
                poCounts.updatedFreightVouchers++;
                logger.info(`[SyncAll] Deleted stale PARENT-FREIGHT journal for same-company PO ${po.poNumber}`);
              }
            };
            await applyParentFreight();

            // INTERCO-FREIGHT vouchers are no longer created — freight is recorded
            // directly inside the purchase voucher. Legacy ones are left in place
            // (they can be deleted manually from the daybook if no longer needed).
          } catch (poErr: unknown) {
            errors.push(`PO ${po.poNumber}: ${getErrorMessage(poErr)}`);
            logger.error(`[SyncAll] Error processing PO ${po.poNumber}:`, { error: poErr });
          }
        }

        const { updatedContainers, updatedContainerCharges, scannedContainers } = await syncContainerTotals(
          allPos,
          companyIdsToProcess,
          errors
        );
        const { scannedPOs, updatedLocalVouchers, updatedParentVouchers, updatedFreightVouchers } = poCounts;
        logger.info(
          `[SyncAll] Done. POs=${scannedPOs} Containers=${scannedContainers} LocalVouchers=${updatedLocalVouchers} ParentVouchers=${updatedParentVouchers} FreightVouchers=${updatedFreightVouchers} ContainerCharges=${updatedContainerCharges} ContainerTotals=${updatedContainers} Skipped=${skipped.length} NotFound=${notFoundParentVouchers.length} Errors=${errors.length}`
        );

        res.json(
          syncAllVouchersResponse(poCounts, {
            scannedContainers,
            updatedContainerCharges,
            updatedContainers,
            skipped,
            notFoundParentVouchers,
            missingParentFreightAccount,
            errors,
          })
        );
      } catch (error: unknown) {
        if (error instanceof PropertiesPurchasingRequired)
          return res.status(409).json({ code: error.code, message: error.message });
        logger.error("[SyncAll] Fatal error:", { error });
        sendHttpError(res, error);
      }
    }
  );

  // Bulk import container tracking from Excel data
}

async function retireFreight(req: Request, companyId: number, freightVoucherNum: string, reason: string) {
  // Freight is now embedded inside the purchase voucher — delete any stale FREIGHT- voucher.
  // Search in the PO's own company, NOT the session company, so the parent company's
  // freight vouchers are never accidentally deleted when processing subsidiary POs.
  const [staleFV] = await db
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.voucherNumber, freightVoucherNum)))
    .limit(1);
  if (staleFV) {
    // Wave 16 (A): retired (soft delete with lines, audited), not hard-deleted.
    await db.transaction((tx) =>
      retireVouchersTx(tx, {
        companyId: companyId,
        voucherIds: [staleFV.id],
        reason: reason,
        actor: sessionRetirementActor(req),
      })
    );
    return true;
  }
  return false;
}

function localTotal(
  hasEmbeddedFreight: boolean,
  poFreightPaidBy: string,
  poFreight: ReturnType<typeof toMoney>,
  grossTotal: ReturnType<typeof toMoney>,
  intercoTotal: ReturnType<typeof toMoney>
) {
  const expectedLocalTotal =
    hasEmbeddedFreight || (poFreightPaidBy === "parent" && poFreight.gt(0)) ? grossTotal : intercoTotal;
  return expectedLocalTotal;
}
