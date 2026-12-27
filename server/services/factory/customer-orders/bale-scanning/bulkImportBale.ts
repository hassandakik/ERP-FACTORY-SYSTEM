import type { DbTransaction } from "../../../../db";
import { normalizeLoadingArticleCode } from "./proformaScanPolicy";
import { customerProformaLines } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import type { ScannedBaleProformaPrice } from "./scannedBalePrice";

/** The proforma line for the bale's article, when the order was built from a proforma. */
export async function findProformaPriceTx(tx: DbTransaction, proformaId: number | null, effectiveArticleCode: string) {
  let proformaPrice: ScannedBaleProformaPrice | null = null;
  if (proformaId) {
    const [pl] = await tx
      .select()
      .from(customerProformaLines)
      .where(
        and(
          eq(customerProformaLines.proformaId, proformaId),
          sql`LOWER(TRIM(${customerProformaLines.articleCode})) = ${normalizeLoadingArticleCode(effectiveArticleCode)}`
        )
      );
    proformaPrice = pl ?? null;
  }
  return proformaPrice;
}
