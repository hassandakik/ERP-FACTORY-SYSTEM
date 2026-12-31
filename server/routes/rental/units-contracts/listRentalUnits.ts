// Extracted from ./units-read.ts
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import type { Request, Response } from "express";
import { getCompanyId } from "../shared";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { eq, and, sql, inArray } from "drizzle-orm";
import { propertyUnits, propertyContracts, propertyMonthlyLedger } from "@shared/schema";
import { loadRentalCoveragePayments } from "../../../services/rental/loadRentalCoveragePayments";
import { rentalCoverageFromTotals } from "./rentalPaymentCoverage";
import { contractBillingSchedule, expectedDueAsOf } from "./contractBillingSchedule";
import { toMoney } from "../../../lib/money";
import type { RentalModule } from "../../../services/rental/shared/rentalLedgerAccounts";
import { loadRentalPaymentTotals } from "../../../services/rental/units-contracts/loadRentalPaymentTotals";

/**
 * WAREHOUSE units marked as "internal lease" (the company occupies its own
 * warehouse). The SHOP view shows them too, so they appear in both views.
 */
async function listInternalWarehouseUnits(companyId: number, module: RentalModule) {
  const allWarehouseUnits = await db
    .select()
    .from(propertyUnits)
    .where(
      and(
        eq(propertyUnits.companyId, companyId),
        eq(propertyUnits.module, module),
        eq(propertyUnits.unitType, "WAREHOUSE"),
        eq(propertyUnits.active, true)
      )
    );
  if (allWarehouseUnits.length) {
    const internalContracts = await db
      .select()
      .from(propertyContracts)
      .where(
        and(
          eq(propertyContracts.companyId, companyId),
          eq(propertyContracts.module, module),
          inArray(
            propertyContracts.unitId,
            allWarehouseUnits.map((u) => u.id)
          ),
          eq(propertyContracts.status, "ACTIVE"),
          eq(propertyContracts.isInternal, true)
        )
      );
    const internalUnitIds = new Set(internalContracts.map((c) => c.unitId));
    return allWarehouseUnits.filter((u) => internalUnitIds.has(u.id));
  }
  return [];
}

export async function listRentalUnits(req: Request, res: Response, module: RentalModule) {
  const companyId = getCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const resolveUnitType = () => (req.query.unitType as string) || "WAREHOUSE";
  const unitType = resolveUnitType();
  // Read only (accounting audit wave 18 A): this page load no longer creates
  // monthly rows or posts scheduled payments and accruals. They post from the
  // daily scheduled job and the Admin/Owner "post due accruals now" action
  // (POST {prefix}/accruals/post-due), dated by the company's business date.
  // The client date only sets what the page shows as due.
  const asOf = getClientDate(req);

  const regularUnits = await db
    .select()
    .from(propertyUnits)
    .where(
      and(
        eq(propertyUnits.companyId, companyId),
        eq(propertyUnits.module, module),
        eq(propertyUnits.unitType, unitType),
        eq(propertyUnits.active, true)
      )
    )
    .orderBy(
      propertyUnits.locationGroup,
      propertyUnits.sortOrder,
      sql`NULLIF(regexp_replace(${propertyUnits.unitNumber}, '[^0-9]', '', 'g'), '')::bigint nulls last`,
      propertyUnits.unitNumber
    );

  const internalWarehouseUnits = unitType === "SHOP" ? await listInternalWarehouseUnits(companyId, module) : [];

  const units = [...regularUnits, ...internalWarehouseUnits];
  const unitIds = units.map((u) => u.id);
  const contracts = unitIds.length
    ? await db
        .select()
        .from(propertyContracts)
        .where(
          and(
            eq(propertyContracts.companyId, companyId),
            eq(propertyContracts.module, module),
            inArray(propertyContracts.unitId, unitIds),
            eq(propertyContracts.status, "ACTIVE")
          )
        )
    : [];
  const contractByUnit = new Map<number, (typeof contracts)[0]>();
  contracts.forEach((c) => contractByUnit.set(c.unitId, c));

  const contractIds = contracts.map((c) => c.id);
  const outstandingByContract = new Map<number, number>(); // stores (expectedAsOf - paidAsOf), can be negative
  const expectedAsOfByContractOuter = new Map<number, number>(); // FIX #8: expose expectedAsOf
  const paidAsOfByContract = new Map<number, number>();
  const scheduledAmountByContract = new Map<number, number>();
  const guaranteeAppliedByContract = new Map<number, number>();

  const coverageByContract = new Map<number, ReturnType<typeof rentalCoverageFromTotals>>();
  if (contractIds.length > 0) {
    // Billing-day-aware expected: only sum months whose billing date has arrived as of asOf
    const ledgerRowsForExp = await db
      .select({
        contractId: propertyMonthlyLedger.contractId,
        year: propertyMonthlyLedger.year,
        month: propertyMonthlyLedger.month,
        expectedAmount: propertyMonthlyLedger.expectedAmount,
      })
      .from(propertyMonthlyLedger)
      .where(inArray(propertyMonthlyLedger.contractId, contractIds));
    const ledgerByContract = new Map<number, typeof ledgerRowsForExp>();
    for (const row of ledgerRowsForExp) {
      const resolveArr = () => ledgerByContract.get(row.contractId) ?? [];
      const arr = resolveArr();
      arr.push(row);
      ledgerByContract.set(row.contractId, arr);
    }
    const coveragePayments = await loadRentalCoveragePayments(contractIds, asOf);
    for (const c of contracts)
      coverageByContract.set(
        c.id,
        rentalCoverageFromTotals(c, ledgerByContract.get(c.id) ?? [], coveragePayments.get(c.id))
      );
    const expectedAsOfByContract = new Map<number, number>();
    for (const c of contracts) {
      const resolveExpectedContractIdDue = () =>
        expectedAsOfByContract.set(c.id, expectedDueAsOf(c, ledgerByContract.get(c.id) ?? [], asOf));
      resolveExpectedContractIdDue();
    }
    // The posted, scheduled and guarantee totals have different eligibility
    // rules, but can be aggregated in one database round trip.
    const paymentTotals = await loadRentalPaymentTotals(contractIds, asOf);
    for (const row of paymentTotals) {
      paidAsOfByContract.set(row.contractId, row.paid);
      scheduledAmountByContract.set(row.contractId, row.scheduled);
      guaranteeAppliedByContract.set(row.contractId, row.guaranteeApplied);
    }
    // outstanding = expected - POSTED paid (negative = prepaid credit)
    for (const c of contracts) {
      const expected = expectedAsOfByContract.get(c.id) ?? 0;
      const resolvePaid = () => paidAsOfByContract.get(c.id) ?? 0;
      const paid = resolvePaid();
      outstandingByContract.set(c.id, toMoney(expected).minus(paid).toNumber());
      expectedAsOfByContractOuter.set(c.id, expected); // FIX #8
    }
  }
  const ownedResults = units.map((u) => {
    const c = contractByUnit.get(u.id);
    const resolveAppliedAsRent = () => (c ? (guaranteeAppliedByContract.get(c.id) ?? 0) : 0);
    const appliedAsRent = resolveAppliedAsRent();
    const guaranteeRemaining = c ? Math.max(0, toMoney(c.guaranteeAmount).minus(appliedAsRent).toNumber()) : null;
    // FIX #8: separate non-negative outstanding and credit fields
    const rawOutstanding = c ? (outstandingByContract.get(c.id) ?? 0) : null;
    const expectedAsOf = c ? (expectedAsOfByContractOuter.get(c.id) ?? 0) : null;
    const paidAsOf = c ? (paidAsOfByContract.get(c.id) ?? 0) : null;
    const scheduledAmount = c ? (scheduledAmountByContract.get(c.id) ?? 0) : null;
    const outstanding = rawOutstanding !== null ? Math.max(0, rawOutstanding) : null;
    const resolvePrepaidCredit = () =>
      rawOutstanding !== null && rawOutstanding < 0 ? Math.abs(rawOutstanding) : null;
    const prepaidCredit = resolvePrepaidCredit();
    const schedule = c ? contractBillingSchedule(c) : null;
    const billingDay = schedule ? schedule.billingDay : null;
    const nextBillingDate = schedule ? schedule.nextBillingDate(asOf) : null;
    return {
      ...u,
      contract: c ?? null,
      expectedAsOf,
      outstanding,
      paidAsOf,
      totalPaid: paidAsOf,
      scheduledAmount,
      prepaidCredit,
      billingDay,
      nextBillingDate,
      paidThrough: c ? (coverageByContract.get(c.id)?.paidThrough ?? null) : null,
      nextPaymentDueDate: c ? (coverageByContract.get(c.id)?.nextPaymentDueDate ?? null) : null,
      guaranteeRemaining,
      isShared: false,
      ownerCompanyName: null as string | null,
    };
  });
  return { done: false as const, companyId, unitType, asOf, ownedResults };
}
