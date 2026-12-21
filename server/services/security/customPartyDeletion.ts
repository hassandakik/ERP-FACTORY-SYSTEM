import { and, eq, isNull } from "drizzle-orm";
import { customers, companySettings } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../db";
import { assertCustomRecordDeletion, CustomDeleteWindowRefusal } from "./customBusinessActionGate";

type Party = "supplier" | "customer";

function calendarDate(created: Date, timezone: string | null | undefined) {
  if (!(created instanceof Date) || !Number.isFinite(created.getTime())) return null;
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(created);
  } catch {
    return null;
  }
}

async function lockPartyCreation(tx: DbTransaction, kind: Party, companyId: number, id: number) {
  const table = kind === "supplier" ? companyScopedSuppliers : customers;
  const [party] = await tx
    .select({ createdAt: table.createdAt })
    .from(table)
    .where(and(eq(table.id, id), eq(table.companyId, companyId), isNull(table.deletedAt)))
    .for("update");
  if (!party) throw new CustomDeleteWindowRefusal("The record is missing or already deleted.");
  const [settings] = await tx
    .select({ timezone: companySettings.timezone })
    .from(companySettings)
    .where(eq(companySettings.companyId, companyId))
    .limit(1);
  return calendarDate(party.createdAt, settings?.timezone);
}

/** Existing legacy callers are unchanged; delegated live deletions recheck a locked record. */
export async function enforceCustomPartyDeletion(
  tx: DbTransaction,
  input: { delegated?: boolean; kind: Party; companyId: number; id: number; userId: string }
) {
  if (!input.delegated) return;
  const recordDate = await lockPartyCreation(tx, input.kind, input.companyId, input.id);
  await assertCustomRecordDeletion(tx, {
    companyId: input.companyId,
    userId: input.userId,
    resource: input.kind === "supplier" ? "erp.suppliers" : "erp.customers",
    recordDate,
  });
}
