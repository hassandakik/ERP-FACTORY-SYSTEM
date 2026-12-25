import { and, eq, isNull } from "drizzle-orm";
import { containerOffloads, containers, vouchers } from "@shared/schema";

/** Vouchers that moved this company's stock: a draft or a deleted voucher did not. */
export const postedVouchersOf = (companyId: number) =>
  and(eq(vouchers.companyId, companyId), isNull(vouchers.deletedAt), eq(vouchers.optional, false));

/** Container offloads that moved this company's stock: a suspended one took its bales out again. */
export const activeOffloadsOf = (companyId: number) =>
  and(eq(containers.companyId, companyId), eq(containerOffloads.optional, false));
