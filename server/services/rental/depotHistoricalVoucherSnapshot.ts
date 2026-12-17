import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { voucherEntries, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { refuseHistoricalRentConversion as refuse } from "./historicalRentAllocation";

type Voucher = typeof vouchers.$inferSelect;
type Entry = typeof voucherEntries.$inferSelect;
export function depotVoucherDigest(voucher: Voucher, entries: Entry[]) {
  return createHash("sha256").update(JSON.stringify({ voucher, entries })).digest("hex");
}

export async function lockDepotVoucherSnapshot(tx: DbTransaction, companyId: number, voucherId: number) {
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .for("update");
  if (!voucher) return refuse("DEPOT_SOURCE_VOUCHER_MISSING");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)))
    .orderBy(voucherEntries.id)
    .for("update");
  return { voucher, entries, digest: depotVoucherDigest(voucher, entries) };
}
