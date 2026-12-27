import { db } from "../../../../db";
import { factoryBaleProducts, factoryBales, customerOrderBales } from "@shared/schema";
import { eq } from "drizzle-orm";

export function loadOrderBales() {
  return db
    .select({
      id: customerOrderBales.id,
      baleId: customerOrderBales.baleId,
      orderBaleArticleCode: customerOrderBales.articleCode,
      baleName: customerOrderBales.baleName,
      baleArticleCode: factoryBales.articleCode,
      baleProductId: factoryBales.productId,
      baleProductName: factoryBales.productName,
      baleReferenceNumber: factoryBales.referenceNumber,
      baleCode: factoryBales.baleCode,
      productArticleCode: factoryBaleProducts.articleCode,
      productName: factoryBaleProducts.name,
    })
    .from(customerOrderBales)
    .leftJoin(factoryBales, eq(customerOrderBales.baleId, factoryBales.id))
    .leftJoin(factoryBaleProducts, eq(factoryBales.productId, factoryBaleProducts.id));
}
