import { masterActor } from "./businessDelegation";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";

import { connectorTransaction } from "./connectorTransaction";
import { propertyContracts, insertPropertyContractSchema, companies } from "@shared/schema";
import { eq } from "drizzle-orm";
import { ensureMonthlyLedgerRows } from "../../routes/rental/shared/monthly-rows";
import { getUtcTodayString } from "../rental/rentalPeriodService";
import { logAudit } from "../../routes/helpers/_helpers";

export const contractSchema = closedObject(
  {
    unitId: { type: "integer", minimum: 1, maximum: 2147483647 },
    tenantName: { type: "string", minLength: 1, maxLength: 120 },
    startDate: { type: "string", minLength: 10, maxLength: 10 },
    rentalAmount: { type: "string", minLength: 1, maxLength: 14 },
    guaranteeAmount: { type: "string", minLength: 1, maxLength: 14 },
    guaranteePeriod: { type: "string", minLength: 1, maxLength: 80 },
  },
  ["unitId", "tenantName", "startDate", "rentalAmount"]
);
function guaranteeTerms(input: Json) {
  const { guaranteeAmount = "0", guaranteePeriod } = input as { guaranteeAmount?: string; guaranteePeriod?: string };
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(guaranteeAmount)) throw new SecurityFault("approval_conflict");
  if (guaranteePeriod !== undefined && (!guaranteePeriod.trim() || Number(guaranteeAmount) === 0))
    throw new SecurityFault("approval_conflict");
  return { guaranteeAmount, guaranteePeriod: guaranteePeriod?.trim() ?? null };
}
async function checkLeaseTerms(db: PoolClient, u: string, companyId: number, input: Json) {
  const tx = connectorTransaction(db),
    actor = await masterActor(tx, companyId, u, { resource: "properties.rentals", action: "create", body: input });
  const { unitId, tenantName, startDate, rentalAmount } = input as {
    unitId: number;
    tenantName: string;
    startDate: string;
    rentalAmount: string;
  };
  const today = getUtcTodayString();
  const [company] = await tx.select().from(companies).where(eq(companies.id, companyId)).for("share");
  const unit = (
    await db.query(
      "select unit_number,location_group from property_units where company_id=$1 and id=$2 and active and module='PROPERTIES' for update",
      [companyId, unitId]
    )
  ).rows[0];
  if (
    !unit ||
    company?.companyType !== "properties" ||
    !/^\d{4}-\d\d-\d\d$/.test(startDate) ||
    !Number.isFinite(Date.parse(startDate)) ||
    new Date(startDate).toISOString().slice(0, 10) !== startDate ||
    Date.parse(today) - Date.parse(startDate) > 366 * 86400000 ||
    !/^\d{1,11}(\.\d{1,2})?$/.test(rentalAmount) ||
    Number(rentalAmount) <= 0 ||
    (
      await db.query(
        "select id from property_contracts where company_id=$1 and unit_id=$2 and module='PROPERTIES' and (status='ACTIVE' or end_date is null or end_date >= $3)",
        [companyId, unitId, startDate]
      )
    ).rowCount
  )
    throw new SecurityFault("approval_conflict");
  return { companyId, tx, actor, unitId, tenantName, startDate, rentalAmount, today, company, unit };
}
export async function contractPlan(db: PoolClient, u: string, companyId: number, input: Json) {
  const leaseTermsState = await checkLeaseTerms(db, u, companyId, input);
  const { tx, actor, unitId, tenantName, startDate, rentalAmount, today, company, unit } = leaseTermsState;
  const guarantee = guaranteeTerms(input);
  const data = insertPropertyContractSchema.parse({
    companyId,
    unitId,
    tenantName: tenantName.trim(),
    startDate,
    rentalAmount,
    module: "PROPERTIES",
    currency: "USD",
    billingPolicy: company.rentalBillingDefault ?? "ANNIVERSARY",
    openingProration: "ACTUAL_DAYS",
    ...guarantee,
  });
  const summary = {
    unitId,
    unitNumber: String(unit.unit_number),
    location: String(unit.location_group),
    tenantName: data.tenantName,
    startDate,
    rentalAmount,
    currency: "USD",
    billingPolicy: String(data.billingPolicy),
    ...guarantee,
    today,
  };
  return {
    summary,
    revision: JSON.stringify(summary),
    async apply() {
      const [contract] = await tx.insert(propertyContracts).values(data).returning();
      await logAudit(
        {
          ...actor,
          companyId,
          action: "create",
          tableName: "property_contracts",
          recordId: contract.id,
          recordIdentifier: "Contract#" + contract.id + " Unit#" + unitId,
          changes: {
            unitId: { old: null, new: unitId },
            rentalAmount: { old: null, new: rentalAmount },
            startDate: { old: null, new: startDate },
            guaranteeAmount: { old: null, new: guarantee.guaranteeAmount },
            guaranteePeriod: { old: null, new: guarantee.guaranteePeriod },
          },
        },
        tx
      );
      await ensureMonthlyLedgerRows(contract.id, today, tx);
      return "property-contract-" + companyId + "-" + contract.id;
    },
  };
}
