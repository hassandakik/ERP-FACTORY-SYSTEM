/**
 * rentalUnitsContractsRoutes: RentalUnitsRead endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { RentalRoutesContext } from "./_helpers";
import type { Express, Request, Response } from "express";
import { getErrorMessage, sendHttpError } from "../../../lib/httpHandlers";
import { logger } from "../../../lib/logger";
import { db } from "../../../db";
import { requireAuth } from "../../../auth";
import { getCompanyId } from "../shared";
import { listFormerTenants } from "../../../services/rental/formerTenantReads";
import { eq, and, inArray, isNull, or } from "drizzle-orm";
import { propertyUnits, propertyContracts, propertyMonthlyLedger, companies } from "@shared/schema";
import { loadRentalCoveragePayments } from "../../../services/rental/loadRentalCoveragePayments";
import { rentalCoverageFromTotals } from "./rentalPaymentCoverage";
import { contractBillingSchedule, expectedDueAsOf } from "./contractBillingSchedule";
import { isPropertiesInternalSourceReference, sharedRentalDisplayTab } from "./internalProjection";
import { toMoney } from "../../../lib/money";
import { listRentalUnits } from "./listRentalUnits";
import { loadRentalPaymentTotals } from "../../../services/rental/units-contracts/loadRentalPaymentTotals";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";

async function ledgerRowsByContract(sharedContractIds: number[]) {
  // Billing-day-aware expected for shared contracts
  const sharedLedgerRows = await db
    .select({
      contractId: propertyMonthlyLedger.contractId,
      year: propertyMonthlyLedger.year,
      month: propertyMonthlyLedger.month,
      expectedAmount: propertyMonthlyLedger.expectedAmount,
    })
    .from(propertyMonthlyLedger)
    .where(inArray(propertyMonthlyLedger.contractId, sharedContractIds));

  const sharedLedgerByContract = new Map<number, typeof sharedLedgerRows>();
  for (const row of sharedLedgerRows) {
    const arr = sharedLedgerByContract.get(row.contractId) ?? [];
    arr.push(row);
    sharedLedgerByContract.set(row.contractId, arr);
  }
  return sharedLedgerByContract;
}

export function registerRentalUnitsReadRoutes(app: Express, ctx: RentalRoutesContext) {
  const { module, urlPrefix, tag } = ctx;

  app.get(`${urlPrefix}/units`, requireAuth, async (req: Request, res: Response) => {
    try {
      if (module === "PROPERTIES" && req.query.history === "ended") {
        const companyId = getCompanyId(req);
        if (!companyId) return sendNoCompanySelected(res);
        res.setHeader("Cache-Control", "private, no-store");
        return res.json(await listFormerTenants(companyId));
      }
      const rentalUnitsResult = await listRentalUnits(req, res, module);
      if (rentalUnitsResult.done) return rentalUnitsResult.value;
      const { companyId, unitType, asOf, ownedResults } = rentalUnitsResult;

      // ── Shared contracts: contracts from OTHER companies that link to this company ──
      // Wrapped in its own try/catch — if the column hasn't been migrated yet this
      // gracefully returns [] so owned units always load.
      let sharedResults: typeof ownedResults = [];
      try {
        // Properties displays internal Factory occupancy and ERP warehouse
        // references in Warehouses. Other shared leases stay in Shops.
        if (unitType === "SHOP" || (module === "PROPERTIES" && unitType === "WAREHOUSE")) {
          const linkedContracts = await db
            .select()
            .from(propertyContracts)
            .where(and(eq(propertyContracts.linkedCompanyId, companyId), eq(propertyContracts.status, "ACTIVE")));

          // Internal source leases are read-only references, not new contracts.
          // An unlinked source can automatically appear in Properties only when
          // there is exactly one active Properties company. With multiple
          // Properties companies, an explicit linkedCompanyId is required.
          let internalSourceContracts: typeof linkedContracts = [];
          if (module === "PROPERTIES") {
            const propertiesCompanies = await db
              .select({ id: companies.id })
              .from(companies)
              .where(and(eq(companies.companyType, "properties"), eq(companies.active, true)));
            const uniquePropertiesCompany = propertiesCompanies.length === 1 && propertiesCompanies[0].id === companyId;
            const sourceScope = uniquePropertiesCompany
              ? or(eq(propertyContracts.companyId, companyId), isNull(propertyContracts.linkedCompanyId))
              : eq(propertyContracts.companyId, companyId);
            internalSourceContracts = await db
              .select()
              .from(propertyContracts)
              .where(
                and(
                  sourceScope,
                  inArray(propertyContracts.module, ["ERP", "FACTORY"]),
                  eq(propertyContracts.status, "ACTIVE"),
                  eq(propertyContracts.isInternal, true)
                )
              );
          }

          const candidateContracts = [
            ...new Map(
              [...linkedContracts, ...internalSourceContracts].map((contract) => [contract.id, contract])
            ).values(),
          ].filter((contract) => !(contract.companyId === companyId && contract.module === module));

          if (candidateContracts.length > 0) {
            const loadSharedUnits = async () => {
              const sharedUnitIds = candidateContracts.map((c) => c.unitId);
              const sharedUnits = await db.select().from(propertyUnits).where(inArray(propertyUnits.id, sharedUnitIds));
              const sharedUnitMap = new Map(sharedUnits.map((u) => [u.id, u]));

              // Filter only the displayed references; keep their original module,
              // contract and ledger ownership unchanged.
              const sharedContracts = candidateContracts.filter((contract) => {
                const unit = sharedUnitMap.get(contract.unitId);
                if (!unit) return false;
                if (isPropertiesInternalSourceReference(module, contract) && !unit.active) return false;
                return sharedRentalDisplayTab(module, contract, unit) === unitType;
              });

              if (sharedContracts.length > 0) {
                const sharedContractIds = sharedContracts.map((c) => c.id);
                const sharedOutstanding = new Map<number, number>();
                const sharedExpected = new Map<number, number>();
                const sharedPaid = new Map<number, number>();
                const sharedScheduled = new Map<number, number>();

                const sharedLedgerByContract = await ledgerRowsByContract(sharedContractIds);
                const coveragePayments = await loadRentalCoveragePayments(sharedContractIds, asOf);
                for (const c of sharedContracts) {
                  const expected = expectedDueAsOf(c, sharedLedgerByContract.get(c.id) ?? [], asOf);
                  // Will set outstanding after loading paid
                  sharedExpected.set(c.id, expected);
                  sharedOutstanding.set(c.id, expected);
                }

                const sharedGuaranteeApplied = new Map<number, number>();
                const paymentTotals = await loadRentalPaymentTotals(sharedContractIds, asOf);
                for (const row of paymentTotals) {
                  sharedPaid.set(row.contractId, row.paid);
                  sharedScheduled.set(row.contractId, row.scheduled);
                  sharedGuaranteeApplied.set(row.contractId, row.guaranteeApplied);
                }

                // Finalize outstanding = expected - paid
                for (const c of sharedContracts) {
                  const expected = sharedExpected.get(c.id) ?? 0;
                  const paid = sharedPaid.get(c.id) ?? 0;
                  sharedOutstanding.set(c.id, toMoney(expected).minus(paid).toNumber());
                }

                // Fetch owner company names
                const ownerCompanyIds = [...new Set(sharedContracts.map((c) => c.companyId))];
                const ownerCompanies = await db
                  .select({ id: companies.id, name: companies.name })
                  .from(companies)
                  .where(inArray(companies.id, ownerCompanyIds));
                const ownerNameMap = new Map(ownerCompanies.map((c) => [c.id, c.name]));

                sharedResults = sharedContracts
                  .map((c) => {
                    const u = sharedUnitMap.get(c.unitId);
                    if (!u) return null;
                    const appliedAsRent = sharedGuaranteeApplied.get(c.id) ?? 0;
                    const guaranteeRemaining = Math.max(0, toMoney(c.guaranteeAmount).minus(appliedAsRent).toNumber());
                    // FIX #8: separate non-negative outstanding and credit fields for shared contracts
                    const rawOutstanding = sharedOutstanding.get(c.id) ?? 0;
                    const expectedAsOf = sharedExpected.get(c.id) ?? 0;
                    const paidAsOf = sharedPaid.get(c.id) ?? 0;
                    const scheduledAmount = sharedScheduled.get(c.id) ?? 0;
                    const outstanding = Math.max(0, rawOutstanding);
                    const prepaidCredit = rawOutstanding < 0 ? Math.abs(rawOutstanding) : null;
                    const { billingDay, nextBillingDate: nextBillingDateFrom } = contractBillingSchedule(c);
                    const nextBillingDate = nextBillingDateFrom(asOf);
                    return {
                      ...u,
                      contract: c,
                      expectedAsOf,
                      outstanding,
                      paidAsOf,
                      totalPaid: paidAsOf,
                      scheduledAmount,
                      prepaidCredit,
                      billingDay,
                      nextBillingDate,
                      ...rentalCoverageFromTotals(
                        c,
                        sharedLedgerByContract.get(c.id) ?? [],
                        coveragePayments.get(c.id)
                      ),
                      guaranteeRemaining,
                      isShared: true,
                      // Properties is a read-only reference to ERP/Factory accounting.
                      isInternalLeaseProjection: isPropertiesInternalSourceReference(module, c),
                      sourceModule: isPropertiesInternalSourceReference(module, c) ? c.module : null,
                      sourceCompanyId: isPropertiesInternalSourceReference(module, c) ? c.companyId : null,
                      ownerCompanyName: ownerNameMap.get(c.companyId) ?? null,
                    };
                  })
                  .filter(Boolean) as typeof ownedResults;
              }
            };
            await loadSharedUnits();
          }
        } // end shared rental tab
      } catch (sharedErr: unknown) {
        // Column may not exist yet in production — owned units still load fine
        logger.warn(`${tag} shared-units skipped:`, { error: getErrorMessage(sharedErr).split("\n")[0] });
      }

      res.json([...ownedResults, ...sharedResults]);
    } catch (e: unknown) {
      logger.error(`${tag} units:`, { error: e });
      sendHttpError(res, e);
    }
  });
}
