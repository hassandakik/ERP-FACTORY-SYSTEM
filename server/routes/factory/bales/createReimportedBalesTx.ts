// Extracted from ./registerBaleReimportRoute.ts
import { plusMoney } from "../../../lib/money";
import { factoryBaleProducts } from "@shared/schema";
import type {
  BaleImportRow,
  ImportedBaleBatch,
  ImportedBaleCategoriesByName,
  ImportedBaleProductsByArticle,
  ImportedBaleProductsByName,
  ReimportBaleRow,
  ReimportTx,
} from "../../../services/factory/bales/baleReimportTypes";
import { addFactoryBaleTx } from "../../../services/factory/factory-stock-writes/factoryBaleWrites";

/** Creates the bales of the sheet (and any product the sheet names for the first time). */
export async function createReimportedBalesTx(
  tx: ReimportTx,
  {
    companyId,
    rows,
    productByName,
    productByArticle,
    categoryByName,
    costedMixIds,
    batch,
  }: {
    companyId: number;
    rows: BaleImportRow[];
    productByName: ImportedBaleProductsByName;
    productByArticle: ImportedBaleProductsByArticle;
    categoryByName: ImportedBaleCategoriesByName;
    costedMixIds: Set<number>;
    batch: ImportedBaleBatch;
  }
) {
  const createdBales: ReimportBaleRow[] = [];
  let totalWeight = 0;

  for (const row of rows) {
    let product = resolveProduct();
    if (!product) {
      const autoCode =
        row.articleCode ||
        "IMP-" +
          row.productName
            .replace(/[^a-zA-Z0-9]/g, "")
            .toUpperCase()
            .substring(0, 20) +
          "-" +
          Date.now().toString(36).slice(-4).toUpperCase();
      const categoryObj = row.category ? categoryByName.get(row.category.toLowerCase()) : null;
      const insertProduct = () =>
        tx
          .insert(factoryBaleProducts)
          .values({
            companyId,
            code: autoCode,
            articleCode: row.articleCode || autoCode,
            name: row.productName,
            active: true,
            ...(categoryObj ? { categoryId: categoryObj.id } : {}),
          })
          .returning();
      const [newProduct] = await insertProduct();
      product = newProduct;
      productByName.set(row.productName.toLowerCase(), product);
      if (row.articleCode) productByArticle.set(row.articleCode.toLowerCase(), product);
    }

    const finalizedAt = resolveFinalizationDate();

    const originalStatus = row.status || "IN_STOCK";

    const insertBale = () =>
      addFactoryBaleTx(tx, {
        companyId,
        productId: product.id,
        erpLocationId: row.erpLocationId,
        baleCode: row.baleCode || product.code,
        referenceNumber: row.referenceNumber,
        articleCode: row.articleCode || product.articleCode,
        productName: row.productName,
        category: row.category || null,
        grade: row.grade || null,
        weightKg: row.weightKg,
        costPerKg: row.costPerKg,
        totalCost: row.totalCost,
        status: originalStatus,
        mixBatchId: row.mixBatchId != null && costedMixIds.has(row.mixBatchId) ? row.mixBatchId : null,
        finalizedAt,
        importBatchId: batch.id,
      });
    const bale = await insertBale();

    createdBales.push({ ...bale, _product: product });
    totalWeight = plusMoney(totalWeight, row.weightKg);

    function resolveProduct() {
      return (
        (row.articleCode ? productByArticle.get(row.articleCode.toLowerCase()) : null) ||
        productByName.get(row.productName.toLowerCase())
      );
    }

    function resolveFinalizationDate() {
      if (row.finalizedAt) {
        const parsed = new Date(row.finalizedAt);
        if (!isNaN(parsed.getTime())) return parsed;
      }
      return new Date();
    }
  }

  return { createdBales, totalWeight };
}
