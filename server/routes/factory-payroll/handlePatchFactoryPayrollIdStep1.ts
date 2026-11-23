// Extracted from ./update.ts
import type { Database } from "../../db";
import type { Request, Response } from "express";
import { parseId } from "../../lib/parseId";
import { eq, and } from "drizzle-orm";
import { prepareProductionBonusesForPayroll } from "../../services/payroll/productionBonusPayrollService";
import { factoryPayrolls } from "@shared/schema";

export async function handlePatchFactoryPayrollIdStep1(req: Request, res: Response, db: Database) {
  const id = parseId(req.params.id);
  if (id === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const {
    bonuses,
    otherBonuses,
    deductions,
    advances,
    overtimeHours,
    overtimePay,
    notes,
    status,
    paymentSource,
    paymentDate,
    paymentReference,
    effectiveDate,
    cashAccountId,
  } = req.body;

  const [existing] = await db
    .select()
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)));
  if (!existing) return { done: true as const, value: res.status(404).json({ message: "Payroll record not found" }) };

  await prepareProductionBonusesForPayroll(db, id);
  // Preparation may reattach a previously-approved orphan allocation and
  // adjust total bonus/net. Use a fresh row as the adjustment baseline.
  const [current] = await db
    .select()
    .from(factoryPayrolls)
    .where(and(eq(factoryPayrolls.id, id), eq(factoryPayrolls.companyId, companyId)));
  if (!current) return { done: true as const, value: res.status(404).json({ message: "Payroll record not found" }) };
  return {
    done: false as const,
    id,
    companyId,
    bonuses,
    otherBonuses,
    deductions,
    advances,
    overtimeHours,
    overtimePay,
    notes,
    status,
    paymentSource,
    paymentDate,
    paymentReference,
    effectiveDate,
    cashAccountId,
    current,
  };
}
