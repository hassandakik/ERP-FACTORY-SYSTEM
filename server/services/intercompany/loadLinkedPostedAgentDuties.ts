import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import {
  containers,
  intercompanyDestinationReceipts,
  intercompanyReceiptLocalChargeVouchers,
  intercompanyTrades,
  suppliers,
  voucherEntries,
  vouchers,
} from "../../../shared/schema";
import { db } from "../../db";
import { activeLinkedReceipt } from "./activeLinkedReceipt";
import { linkedReceiptEffectiveDate } from "./linkedReceiptEffectiveFields";
import { hasLinkedOffloadReadSchema } from "./linked-offload-read-model/linkedOffloadReadModel";

/** Read actual destination duty liabilities from linked receipts, not the
 * physical owner’s OTW status or estimated duty. No accounting writes. */
export async function loadLinkedPostedAgentDuties(companyId: number) {
  if (!(await hasLinkedOffloadReadSchema())) return [];
  const availability = await db.execute<{ present: boolean }>(
    sql`SELECT to_regclass('public.intercompany_receipt_local_charge_vouchers') IS NOT NULL AS present`
  );
  if (!availability.rows[0]?.present) return [];
  const t = intercompanyTrades;
  const r = intercompanyDestinationReceipts;
  const charge = intercompanyReceiptLocalChargeVouchers;
  return db
    .select({
      id: containers.id,
      containerNumber: containers.containerNumber,
      companyId: r.destinationCompanyId,
      numberPlate: containers.numberPlate,
      offloadDate: linkedReceiptEffectiveDate,
      borderDate: containers.borderDate,
      createdAt: containers.createdAt,
      transporter: containers.transporter,
      location: containers.trackingLocation,
      dutyFee: voucherEntries.creditAmount,
      dutyAccountId: voucherEntries.ledgerAccountId,
      agent: containers.agent,
      status: sql<string>`'OFFLOADED'`,
      supplierName: suppliers.legalName,
      supplierCode: suppliers.code,
    })
    .from(r)
    .innerJoin(
      t,
      and(
        eq(t.id, r.tradeId),
        eq(t.relationshipId, r.relationshipId),
        eq(t.destinationCompanyId, r.destinationCompanyId),
        eq(t.state, "active")
      )
    )
    .innerJoin(containers, and(eq(containers.id, t.physicalContainerId), eq(containers.companyId, t.sourceCompanyId)))
    .leftJoin(suppliers, eq(suppliers.id, containers.supplierId))
    .innerJoin(
      charge,
      and(eq(charge.tradeId, t.id), eq(charge.destinationCompanyId, r.destinationCompanyId), eq(charge.kind, "duties"),
        eq(charge.receiptGeneration, sql<string>`(SELECT c.receipt_generation FROM public.intercompany_receipt_local_charge_vouchers c WHERE c.voucher_id=${r.localChargeVoucherId})`))
    )
    .innerJoin(vouchers, and(eq(vouchers.id, charge.voucherId), eq(vouchers.companyId, r.destinationCompanyId)))
    .innerJoin(
      voucherEntries,
      and(eq(voucherEntries.voucherId, vouchers.id), eq(voucherEntries.companyId, r.destinationCompanyId))
    )
    .where(linkedPostedAgentDutyFilter(companyId));
}

/** The rows a company's linked posted Agent/Duty report includes (exported so its SQL can be checked). */
export function linkedPostedAgentDutyFilter(companyId: number) {
  const r = intercompanyDestinationReceipts;
  return and(
    eq(r.destinationCompanyId, companyId),
    activeLinkedReceipt(),
    isNotNull(linkedReceiptEffectiveDate),
    // The database has deleted_at, but the legacy ERP Drizzle table does not
    // declare it. Use the qualified physical column rather than undefined.
    sql`${containers}."deleted_at" IS NULL`,
    isNotNull(containers.agent),
    sql`trim(${containers.agent}) <> ''`,
    eq(vouchers.sourceModule, "INTERCOMPANY_CONTAINER"),
    eq(vouchers.currency, "USD"),
    eq(vouchers.optional, false),
    isNull(vouchers.deletedAt),
    isNull(vouchers.reversalOfVoucherId),
    sql`NOT EXISTS (SELECT 1 FROM vouchers rev WHERE rev.company_id = ${companyId}
      AND rev.reversal_of_voucher_id = ${vouchers.id} AND rev.deleted_at IS NULL AND NOT rev.optional)`,
    isNotNull(voucherEntries.ledgerAccountId),
    gt(voucherEntries.creditAmount, "0")
  );
}
