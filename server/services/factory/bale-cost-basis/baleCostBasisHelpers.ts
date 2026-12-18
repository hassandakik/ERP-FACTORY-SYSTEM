// Extracted from ./baleCostBasis.ts
import type { DatabaseOrTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpHandlers";
import { stockEntryCutoverTx } from "../stockImportPolicy";

export const FACTORY_BALE_REQUIRES_COSTED_MIX = "FACTORY_BALE_REQUIRES_COSTED_MIX" as const;

export const FACTORY_BALE_REQUIRES_COSTED_MIX_MESSAGE =
  "Under perpetual inventory a bale must come from a costed mix. Choose the mix the bales were pressed from.";

/**
 * A stock-entry bale with no mix once the cut-over applies to its date (wave
 * 17 B, owner decision 2): it would be costed at the catalogue production
 * price, which is not a cost the factory incurred.
 */
export class FactoryBaleWithoutMixRefusalError extends HttpError {
  readonly code = FACTORY_BALE_REQUIRES_COSTED_MIX;
  constructor(readonly articleCodes: string[]) {
    super(409, FACTORY_BALE_REQUIRES_COSTED_MIX_MESSAGE);
    this.name = "FactoryBaleWithoutMixRefusalError";
  }
}

/** Garbage bales (HMD16… or H&M16…) cost nothing by rule, so they need no mix. */
export const isZeroCostArticle = (articleCode: string | null | undefined) => Boolean(articleCode?.startsWith("HMD16") || articleCode?.startsWith("H&M16"));

/**
 * Refuses stock-entry bales with no mix once the company's cut-over applies
 * (decision 2). Before the cut-over they keep the catalogue price and are
 * listed as unvalued by the readiness report (noMixCataloguePricedBales), and
 * the cut-over apply refuses while any is stock.
 *
 * Wave 18 C: the cut-over is tested on the company's business date as well as
 * the client's entry date (stockEntryCutoverTx), so a back-dated entry no
 * longer passes the guard; once the cut-over applies, an entry dated before
 * the cut-over date is refused (FACTORY_STOCK_ENTRY_BEFORE_CUTOVER).
 */
export async function assertStockEntryHasCostedMixTx(
  executor: DatabaseOrTransaction,
  companyId: number,
  date: string,
  articleCodes: ReadonlyArray<string | null | undefined>
): Promise<void> {
  const { perpetual } = await stockEntryCutoverTx(executor, companyId, date);
  const priced = [...new Set(articleCodes.filter((code) => !isZeroCostArticle(code)).map((code) => String(code)))];
  if (priced.length === 0) return;
  if (perpetual) throw new FactoryBaleWithoutMixRefusalError(priced);
}
