import { masterActor } from "./businessDelegation";
import { and, eq } from "drizzle-orm";
import { propertyUnits, propertyContracts, insertPropertyUnitSchema } from "@shared/schema";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { type Change } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { writeAuditEvent, type AuditChanges } from "../audit";
const unitId = { type: "integer", minimum: 1, maximum: 2147483647 } as const;
const text = { type: "string", minLength: 1, maxLength: 120 } as const;
export const rentalSchemas = {
  create: closedObject({ unitNumber: text, locationGroup: text, unitType: { ...text, enum: ["SHOP", "WAREHOUSE"] } }),
  edit: closedObject({ unitId, notes: { type: "string", maxLength: 500 } }),
  delete: closedObject({ unitId }),
};
function conflict(): never {
  throw new SecurityFault("approval_conflict");
}
async function lockRentalUnit(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  { resource, action }: { resource: string; action: Change },
  input: Json
) {
  const tx = connectorTransaction(db),
    actor = await masterActor(tx, companyId, employeeId, { resource, action, body: input });
  const module = resource === "erp.rentals" ? "ERP" : "FACTORY";
  const data = input as Record<string, string | number>;
  const scope = and(eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module));
  const create = action === "create" ? insertPropertyUnitSchema.parse({ ...data, module, companyId }) : null;
  const [existing] = await tx
    .select()
    .from(propertyUnits)
    .where(
      and(scope, create ? eq(propertyUnits.unitNumber, create.unitNumber) : eq(propertyUnits.id, Number(data.unitId)))
    )
    .for("update");
  const conflictingUnit = () =>
    create ? existing || !create.unitNumber.trim() || !create.locationGroup.trim() : !existing?.active;
  if (conflictingUnit()) conflict();
  const unit = create ?? existing;
  const notes = String(data.notes ?? "");
  if (action === "edit" && notes === (existing.notes ?? "")) conflict();
  return { companyId, action, tx, actor, module, scope, create, existing, unit, notes };
}
export async function rentalPlan(
  db: PoolClient,
  employeeId: string,
  companyId: number,
  { resource, action }: { resource: string; action: Change },
  input: Json
) {
  const rentalUnitState = await lockRentalUnit(db, employeeId, companyId, { resource, action }, input);
  const { tx, actor, module, scope, create, existing, unit, notes } = rentalUnitState;
  if (action === "delete") {
    const contracts = await tx
      .select({ id: propertyContracts.id })
      .from(propertyContracts)
      .where(
        and(
          eq(propertyContracts.companyId, companyId),
          eq(propertyContracts.module, module),
          eq(propertyContracts.unitId, existing.id),
          eq(propertyContracts.status, "ACTIVE")
        )
      )
      .limit(1)
      .for("share");
    if (contracts.length) conflict();
  }
  const summary = {
    module,
    unitNumber: unit.unitNumber,
    unitType: unit.unitType,
    locationGroup: unit.locationGroup,
    previousNotes: action === "edit" ? existing.notes : null,
    effect: action === "delete" ? "deactivate" : action,
  };
  async function apply() {
    const [row] = create
      ? await tx.insert(propertyUnits).values(create).returning()
      : await tx
          .update(propertyUnits)
          .set(action === "delete" ? { active: false } : { notes })
          .where(and(scope, eq(propertyUnits.id, existing.id), eq(propertyUnits.active, true)))
          .returning();
    const unexpectedUnitState = () =>
      !row ||
      row.companyId !== companyId ||
      row.module !== module ||
      row.unitNumber !== unit.unitNumber ||
      row.active === (action === "delete") ||
      (action === "edit" && row.notes !== notes);
    if (unexpectedUnitState()) conflict();
    const changes: AuditChanges = create
      ? { unitNumber: { old: null, new: row.unitNumber } }
      : action === "edit"
        ? { notes: { old: existing.notes, new: notes } }
        : { active: { old: true, new: false } };
    await writeAuditEvent(
      {
        ...actor,
        companyId,
        tableName: "property_units",
        action: action === "edit" ? "update" : action,
        recordId: row.id,
        recordIdentifier: row.unitNumber,
        changes,
      },
      tx
    );
    return "rental-" + action + "-" + companyId + "-" + row.id;
  }
  return { summary, revision: JSON.stringify(existing ?? null), apply };
}
