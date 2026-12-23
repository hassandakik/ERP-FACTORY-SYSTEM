import { masterActor } from "./businessDelegation";
import { closedObject } from "hmd-system-connector/mcp/schema";
import { SecurityFault, type Json } from "hmd-system-connector/security";
import type { PoolClient } from "pg";
import { locations } from "@shared/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import { retailProductWriteSchema } from "@shared/schema";
import { validateRetailVariantPayload } from "../retail/retailProductValidation";
import { createRetailProductTx } from "../../routes/registerRetailProductCatalogRoutes";

const name = { type: "string", minLength: 1, maxLength: 100 } as const;
const price = { type: "string", minLength: 1, maxLength: 12 } as const;
export const retailSchema = closedObject(
  {
    code: name,
    name: { ...name, maxLength: 240 },
    brandName: { ...name, maxLength: 120 },
    category: { ...name, maxLength: 160 },
    description: { ...name, maxLength: 5000 },
    active: { type: "boolean" },
    variants: {
      type: "array",
      minItems: 1,
      maxItems: 250,
      items: closedObject(
        {
          color: name,
          size: name,
          cost: price,
          sellingPrice: price,
          barcode: { ...name, maxLength: 191 },
          sku: { ...name, maxLength: 191 },
          lowStockThreshold: price,
          active: { type: "boolean" },
          stocks: {
            type: "array",
            minItems: 1,
            maxItems: 50,
            items: closedObject({
              locationId: { type: "integer", minimum: 1, maximum: 2147483647 },
              quantity: { type: "number", minimum: 0, maximum: 100000000 },
            }),
          },
        },
        ["size", "cost", "sellingPrice"]
      ),
    },
  },
  ["code", "name", "variants"]
);
async function retailLocations(
  tx: ReturnType<typeof connectorTransaction>,
  c: number,
  data: ReturnType<typeof retailProductWriteSchema.parse>
) {
  const ids = new Set<number>();
  for (const v of data.variants) {
    if (new Set(v.stocks.map((s) => s.locationId)).size !== v.stocks.length)
      throw new SecurityFault("approval_conflict");
    for (const s of v.stocks) {
      if (!/^\d+(\.\d{1,6})?$/.test(String(s.quantity))) throw new SecurityFault("approval_conflict");
      ids.add(s.locationId);
    }
  }
  if (!ids.size) return [];
  const rows = await tx
    .select({ id: locations.id, name: locations.name })
    .from(locations)
    .where(
      and(
        eq(locations.companyId, c),
        eq(locations.active, true),
        isNull(locations.deletedAt),
        inArray(locations.id, [...ids])
      )
    )
    .orderBy(locations.id)
    .for("share");
  if (rows.length !== ids.size) throw new SecurityFault("access_denied");
  return rows;
}
export async function retailPlan(db: PoolClient, u: string, c: number, input: Json) {
  const tx = connectorTransaction(db);
  await masterActor(tx, c, u, { resource: "retail.products", action: "create", body: input });
  const data = retailProductWriteSchema.parse(input);
  validateRetailVariantPayload(data);
  const locations = await retailLocations(tx, c, data);
  for (const v of data.variants)
    if (![v.cost, v.sellingPrice].every((x) => /^\d{1,8}(\.\d{1,2})?$/.test(String(x))))
      throw new SecurityFault("approval_conflict");
  if (
    !(await db.query("select id from companies where id=$1 and company_type='retail' for share", [c])).rowCount ||
    (await db.query("select id from retail_products where company_id=$1 and code=$2", [c, data.code])).rowCount
  )
    throw new SecurityFault("approval_conflict");
  return {
    summary: { product: input, locations },
    revision: JSON.stringify([data, locations]),
    async apply() {
      const id = await createRetailProductTx(tx, c, data, u);
      return "retail-product-" + c + "-" + id;
    },
  };
}
