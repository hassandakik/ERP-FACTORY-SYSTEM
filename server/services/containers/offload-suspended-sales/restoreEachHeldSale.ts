export interface RestoredOffloadSales {
  /** Sales posted again at the new cost. */
  restored: number;
  /** Sales still optional because the books refused to post them again. */
  stillOptional: number;
}

interface HeldSaleSteps<Sale> {
  /** Closes a hold with nothing left to restore. */
  close(sale: Sale): Promise<void>;
  /** Posts the sale again; false when the books refused and it stays held. */
  restore(sale: Sale): Promise<boolean>;
}

/** Walks the held sales in order and counts what was posted again and what still waits. */
export async function restoreEachHeldSale<Sale extends { deleted: boolean; optional: boolean }>(
  sales: Sale[],
  steps: HeldSaleSteps<Sale>
): Promise<RestoredOffloadSales> {
  let restored = 0;
  let stillOptional = 0;
  for (const sale of sales) {
    // Deleted, or posted again by hand since: nothing is left to restore.
    if (sale.deleted || !sale.optional) await steps.close(sale);
    else if (await steps.restore(sale)) restored += 1;
    else stillOptional += 1;
  }
  return { restored, stillOptional };
}
