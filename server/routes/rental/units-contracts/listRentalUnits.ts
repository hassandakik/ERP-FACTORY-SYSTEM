// Extracted from ./units-read.ts
import type { Request, Response } from "express";
import { getCompanyId } from "../shared";
import {
  getRentalBillingDay,
  getRentalPeriodDueDate,
  rentalBillingTerms,
} from "../../../services/rental/rentalPeriodService";
import { getClientDate } from "../../../lib/dateUtils";
import { db } from "../../../db";
import { eq, and, sql, inArray } from "drizzle-orm";
import { propertyUnits, propertyContracts, propertyMonthlyLedger } from "@shared/schema";
import { computeNextBillingDate } from "./_helpers";
import { sumMoney, toMoney } from "../../../lib/money";
import type { RentalModule } from "../shared/ledger";
import { loadRentalPaymentTotals } from "./loadRentalPaymentTotals";

export async function listRentalUnits(req: Request, res: Response, module: RentalModule) {
  const companyId = getCompanyId(req);
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const unitType = (req.query.unitType as string) || "WAREHOUSE";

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

  // When viewing SHOP type, also pull in any WAREHOUSE units that are marked as
  // "internal lease" (the company occupies its own warehouse) so they appear in both views.
  let internalWarehouseUnits: typeof regularUnits = [];
  if (unitType === "SHOP") {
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
      internalWarehouseUnits = allWarehouseUnits.filter((u) => internalUnitIds.has(u.id));
    }
  }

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
      const arr = ledgerByContract.get(row.contractId) ?? [];
      arr.push(row);
      ledgerByContract.set(row.contractId, arr);
    }

    const expectedAsOfByContract = new Map<number, number>();
    for (const c of contracts) {
      const terms = rentalBillingTerms(c);
      const billingDay = getRentalBillingDay(c.startDate as string, c.id, terms);
      const rows = ledgerByContract.get(c.id) ?? [];
      const expected = sumMoney(
        rows
          .filter((row) => getRentalPeriodDueDate(row.year, row.month, billingDay, c.id, terms, c.startDate) <= asOf)
          .map((row) => row.expectedAmount as string)
      );
      expectedAsOfByContract.set(c.id, expected.toNumber());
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
      const paid = paidAsOfByContract.get(c.id) ?? 0;
      outstandingByContract.set(c.id, toMoney(expected).minus(paid).toNumber());
      expectedAsOfByContractOuter.set(c.id, expected); // FIX #8
    }
  }

  const ownedResults = units.map((u) => {
    const c = contractByUnit.get(u.id);
    const appliedAsRent = c ? (guaranteeAppliedByContract.get(c.id) ?? 0) : 0;
    const guaranteeRemaining = c ? Math.max(0, toMoney(c.guaranteeAmount).minus(appliedAsRent).toNumber()) : null;
    // FIX #8: separate non-negative outstanding and credit fields
    const rawOutstanding = c ? (outstandingByContract.get(c.id) ?? 0) : null;
    const expectedAsOf = c ? (expectedAsOfByContractOuter.get(c.id) ?? 0) : null;
    const paidAsOf = c ? (paidAsOfByContract.get(c.id) ?? 0) : null;
    const scheduledAmount = c ? (scheduledAmountByContract.get(c.id) ?? 0) : null;
    const outstanding = rawOutstanding !== null ? Math.max(0, rawOutstanding) : null;
    const prepaidCredit = rawOutstanding !== null && rawOutstanding < 0 ? Math.abs(rawOutstanding) : null;
    const terms = c ? rentalBillingTerms(c) : undefined;
    const billingDay = c ? getRentalBillingDay(c.startDate as string, c.id, terms) : null;
    const nextBillingDate =
      c && billingDay !== null ? computeNextBillingDate(billingDay, asOf, c.id, terms, c.startDate) : null;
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
      guaranteeRemaining,
      isShared: false,
      ownerCompanyName: null as string | null,
    };
  });
  return { done: false as const, companyId, unitType, asOf, ownedResults };
}
