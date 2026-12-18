/**
 * factoryContainersRoutes: FactoryContainerCreate endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorMessage } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { resolveStoredFxRateOrThrow } from "../../../services/factory/currencyConversion";
import { writeDaybookEntry, getOrCreateLedgerAccount } from "../helpers/_helpers";
import { FactoryFxRateRequiredError } from "../../../services/factory/factoryDocumentFxRate";
import { factorySuppliers, factoryContainers, insertFactoryContainerSchema } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  postFactoryVoucherTx,
  type FactoryVoucherLine,
} from "../../../services/factory/factory-voucher-posting/factoryVoucherPosting";
import { closedPeriodErrorResponse } from "../../../lib/closedPeriodError";
import { containerFreightFxRateToUsd } from "../../../services/factory/factoryVoucherEntryAmounts";
import { syncContainerCommissionJournalTx } from "../../../services/factory/containerCommissionJournal";
import { toMoney } from "../../../lib/money";
import { clientRequestId, emptyQuery, validateRequest, type RequestSchemas } from "../../../lib/validateRequest";
import { prepareContainerCreate } from "./prepareContainerCreate";

// The handler re-parses with the session companyId; the body never carries it.
// Every key the clients send is a factory_containers column in this schema,
// plus the browser fetch guard's retry identity.
const createContainerInput = {
  query: emptyQuery,
  body: insertFactoryContainerSchema.omit({ companyId: true }).extend({ clientRequestId }).strict(),
} satisfies RequestSchemas;

export function registerFactoryContainerCreateRoutes(app: Express) {
  app.post(
    "/api/factory/containers",
    requireAuth,
    validateRequest(createContainerInput),
    async (req: Request, res: Response) => {
      const _t = Date.now();
      const _uid = req.session.userId;
      const _cid = req.session.factoryCompanyId || req.session.currentCompanyId;
      try {
        const containerCreate = await prepareContainerCreate(_uid, _cid, req, res);
        if (containerCreate.done) return containerCreate.value;
        const { companyId, today, values } = containerCreate;

        // Ledger accounts the journals below may need are looked up (or created)
        // first; an account is master data, not a posting.
        const importCostAccId = await getOrCreateLedgerAccount(companyId, "FACTORY_IMPORT_COST", "Factory Import Cost");

        // Wave 7: the container, its daybook row, the goods journal FACTORY-IMPORT,
        // the freight journal FACTORY-FREIGHT and the commission journal
        // FACTORY-COMM-{container} commit together or not at all. Before, only the
        // container and its commission journal shared a transaction, so a failed
        // goods or freight journal left a container with part of its postings.
        const container = await db.transaction(async (tx) => {
          const [container] = await tx.insert(factoryContainers).values(values).returning();
          await syncContainerCommissionJournalTx(tx, companyId, container.id);

          let supplierNameForDesc = "";
          if (container.supplierId) {
            const [sup] = await tx
              .select({ name: factorySuppliers.name })
              .from(factorySuppliers)
              .where(eq(factorySuppliers.id, container.supplierId));
            supplierNameForDesc = getSupName(sup);
          }
          const kgForDesc = toMoney(container.totalKg).toNumber();
          const rateForDesc = toMoney(container.ratePerKg).toNumber();
          const ccyForDesc = container.currencyCode || "USD";
          const descParts = [
            container.containerNumber,
            supplierNameForDesc,
            formatWeight(kgForDesc),
            rateForDesc > 0 ? `${rateForDesc} ${ccyForDesc}/kg` : null,
          ].filter(Boolean);

          // Exact: 1000.5 kg at 0.35 is 350.175, kept as 350.18; the float product
          // 350.17499999999995 was kept as 350.17.
          const goodsValue = toMoney(container.ratePerKg).times(toMoney(container.totalKg));

          await writeDaybookEntry(tx, {
            companyId,
            txDate: container.arrivalDate || today,
            txType: "CONTAINER_IMPORT",
            referenceId: container.id,
            referenceTable: "factory_containers",
            description: descParts.join(" · "),
            currencyCode: ccyForDesc,
            amountCurrency: goodsValue.toNumber(),
            fxRateToUsd: resolveStoredFxRateOrThrow(ccyForDesc, container.fxRateToUsd, container.fxRateConfirmed),
          });

          // Double-entry: Goods value — Dr Factory Import Cost / Cr Supplier Payable.
          // Phase 22 (C): posted through the engine with the container's posting
          // identity (a replay returns this voucher); the FACTORY-IMPORT-{container}-
          // family number is read as its identity elsewhere, so it keeps the prefix
          // with a deterministic suffix (was Date.now()).
          const containerFx = resolveStoredFxRateOrThrow(
            container.currencyCode,
            container.fxRateToUsd,
            container.fxRateConfirmed
          );
          if (goodsValue.greaterThan(0) && container.supplierId) {
            await postFactoryVoucherTx(tx, {
              companyId,
              voucherNumber: (generation) => `FACTORY-IMPORT-${container.id}-${generation}`,
              voucherDate: container.arrivalDate || today,
              description: `Goods import - container ${container.containerNumber}`,
              currency: container.currencyCode || "USD",
              fxRateToUsd: String(containerFx),
              source: { sourceType: "factory-container-import", sourceId: container.id, phase: "goods" },
              lines: [
                {
                  ledgerAccountId: importCostAccId,
                  debit: goodsValue,
                  narration: `Goods import cost - container ${container.containerNumber}`,
                },
                {
                  factorySupplierId: container.supplierId,
                  credit: goodsValue,
                  narration: `Goods payable to supplier - container ${container.containerNumber}`,
                },
              ],
            });
          }

          // Commission: posted above as FACTORY-COMM-{container} (Dr import cost /
          // Cr the commission payee). The factory supplier pages add the container's
          // commission from the container row and read only debit voucher lines as
          // payments, so the journal's credit line is not counted twice there.

          // Double-entry: Freight
          // If freightPaidBy='own': Dr Freight Expense / Cr own ledger account
          // If freightPaidBy='supplier' (default): Dr Freight Expense / Cr Supplier Payable
          const freightAmt = toMoney(container.freight);
          const freightCcy = container.freightCurrencyCode || container.currencyCode || "USD";
          const freightPaidBy = container.freightPaidBy || "supplier";
          const freightOwnAcctId = container.freightOwnAccountId ?? null;
          if (freightAmt.greaterThan(0) && container.freightAccountId) {
            let creditLine: FactoryVoucherLine;

            postOwnFreight();
            await postFactoryVoucherTx(tx, {
              companyId,
              voucherType: getVoucherType(freightPaidBy),
              voucherNumber: `FACTORY-FREIGHT-${container.id}`,
              voucherDate: container.arrivalDate || today,
              description: `Freight on container ${container.containerNumber}`,
              currency: freightCcy,
              // Factory freight FX rate (BASE_PER_TRANSACTION: USD per foreign unit)
              fxRateToUsd: String(containerFreightFxRateToUsd(container)),
              source: { sourceType: "factory-container-freight", sourceId: container.id, phase: "freight" },
              lines: [
                {
                  ledgerAccountId: container.freightAccountId,
                  debit: freightAmt,
                  narration: `Freight expense - container ${container.containerNumber}`,
                },
                creditLine,
              ],
            });

            function postOwnFreight() {
              if (freightPaidBy === "own" && freightOwnAcctId) {
                // Cr Own account (paid by company itself)
                creditLine = {
                  ledgerAccountId: freightOwnAcctId,
                  credit: freightAmt,
                  narration: `Freight paid via own account - container ${container.containerNumber}`,
                };
              } else if (freightPaidBy === "supplier" && container.freightSupplierId) {
                // Cr Supplier Payable
                creditLine = {
                  factorySupplierId: container.freightSupplierId,
                  credit: freightAmt,
                  narration: `Freight payable to supplier - container ${container.containerNumber}`,
                };
              } else {
                // A one-sided freight journal would leave the voucher unbalanced;
                // the container is not created (the transaction rolls back).
                throw new Error("Freight needs a purchase supplier or an own account to credit");
              }
            }
          }
          return container;
        });

        logger.info("factory container create succeeded", {
          module: "factoryContainers",
          action: "create",
          userId: _uid,
          companyId: _cid,
          containerId: container.id,
          durationMs: Date.now() - _t,
        });
        res.json(container);
      } catch (error: unknown) {
        logger.error("factory container create failed", {
          module: "factoryContainers",
          action: "create",
          userId: _uid,
          companyId: _cid,
          durationMs: Date.now() - _t,
          error,
        });
        logger.error("Error creating factory container:", { error: error });
        if (error instanceof FactoryFxRateRequiredError) return res.status(409).json(error.body);
        const closed = closedPeriodErrorResponse(error);
        if (closed) return res.status(closed.status).json(closed.body);
        const cause = ((error as { cause?: unknown })?.cause ?? error) as { code?: string; detail?: string };
        if (cause?.code === "23505" && cause?.detail?.includes("container_number")) {
          return res
            .status(409)
            .json({ message: "A container with this number already exists. Please use a different container number." });
        }
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function getVoucherType(freightPaidBy: string) {
  return freightPaidBy === "own" ? "Payment" : "Journal";
}

function formatWeight(kgForDesc: number) {
  return kgForDesc > 0 ? `${kgForDesc.toLocaleString()} kg` : null;
}

function getSupName(sup: { name: string }) {
  return sup?.name || "";
}
