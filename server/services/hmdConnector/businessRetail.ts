import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { administrator } from "./businessLedger";
import { connectorTransaction } from "./connectorTransaction";
import { retailProductWriteSchema } from "@shared/schema";
import { validateRetailVariantPayload } from "../retail/retailProductValidation";
import { createRetailProductTx } from "../../routes/registerRetailProductCatalogRoutes";

const name = { type: "string", minLength: 1, maxLength: 100 } as const;
const price = { type: "string", minLength: 1, maxLength: 12 } as const;
export const retailSchema = closedObject({
  code: name,
  name,
  brandName: name,
  variants: {
    type: "array",
    minItems: 1,
    maxItems: 5,
    items: closedObject({ color: name, size: name, cost: price, sellingPrice: price }),
  },
});
export async function retailPlan(db: PoolClient, u: string, c: number, input: Json) {
  const tx = connectorTransaction(db);
  await administrator(tx, c, u);
  const data = retailProductWriteSchema.parse(input);
  validateRetailVariantPayload(data);
  for (const v of data.variants)
    if (![v.cost, v.sellingPrice].every((x) => /^\d{1,8}(\.\d{1,2})?$/.test(String(x))))
      throw new SecurityFault("approval_conflict");
  if (
    !(await db.query("select id from companies where id=$1 and company_type='retail' for share", [c])).rowCount ||
    (await db.query("select id from retail_products where company_id=$1 and code=$2", [c, data.code])).rowCount
  )
    throw new SecurityFault("approval_conflict");
  return {
    summary: input,
    revision: JSON.stringify(data),
    async apply() {
      const id = await createRetailProductTx(tx, c, data, u);
      return "retail-product-" + c + "-" + id;
    },
  };
}
