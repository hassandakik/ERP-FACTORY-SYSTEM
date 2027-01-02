import { stockItems, type factoryBaleProducts, type factoryBales } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { receiveBaleStockTx } from "./receiveBaleStockTx";
import { addQuantity } from "./stockEntryValues";

type ImportedProduct = typeof factoryBaleProducts.$inferSelect;

interface ImportedBales {
  companyId: number;
  locationId: number;
  bales: Pick<typeof factoryBales.$inferSelect, "id" | "productName">[];
  /** The company's products by lower-case name, the ones this import created included. */
  productByName: ReadonlyMap<string, ImportedProduct>;
}

/** Receives the bales of a historical Excel import into the ERP stock of their product's code. */
export async function receiveImportedBalesTx(tx: DbTransaction, imported: ImportedBales) {
  const { companyId, locationId, bales, productByName } = imported;
  const stockItemByCode = new Map<string, number>();
  const quantities = new Map<number, { qty: number }>();
  for (const bale of bales) {
    const product = productByName.get((bale.productName ?? "").toLowerCase());
    const code = product && (product.articleCode || product.code);
    if (!product || !code) continue;
    let stockItemId = stockItemByCode.get(code);
    if (!stockItemId) {
      stockItemId = await importedStockItemTx(tx, companyId, code, product.name);
      stockItemByCode.set(code, stockItemId);
    }
    addQuantity(quantities, stockItemId);
  }
  await receiveBaleStockTx(tx, {
    companyId,
    locationId,
    sourceType: "factory-bale-import",
    baleIds: bales.map((bale) => bale.id),
    quantities,
  });
}

/** The ERP stock item of a product code, created when the company has none yet. */
async function importedStockItemTx(tx: DbTransaction, companyId: number, code: string, name: string) {
  const [existing] = await tx
    .select({ id: stockItems.id })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.code, code)));
  if (existing) return existing.id;
  const [created] = await tx
    .insert(stockItems)
    .values({ companyId, code, name, uom: "BALE", active: true })
    .returning({ id: stockItems.id });
  return created.id;
}
