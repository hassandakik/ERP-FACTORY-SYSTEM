// Extracted from ./retailVoucherDeletion.ts
import { and, eq } from "drizzle-orm";
import { accountingPostingRequests, retailProductVariants, type Voucher } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}
export type Posting = typeof accountingPostingRequests.$inferSelect;

export async function originalProductTx(tx: DbTransaction, voucher: Voucher, marker: Posting) {
  const companyId = voucher.companyId;
  const match = /^Retail product stock · product (\d+) · variant (\d+)$/.exec(voucher.description ?? "");
  check(
    match && voucher.voucherNumber === "RETAIL-STK-PRODUCT-" + marker.sourceId,
    "Original Retail product voucher identity is invalid"
  );
  const productId = Number(match[1]);
  const variantId = Number(match[2]);
  const [variant] = await tx
    .select({ id: retailProductVariants.id })
    .from(retailProductVariants)
    .where(
      and(
        eq(retailProductVariants.companyId, companyId),
        eq(retailProductVariants.id, variantId),
        eq(retailProductVariants.productId, productId)
      )
    )
    .for("update");
  check(variant, "Original Retail product variant is missing");
  return { variantId, productId };
}
