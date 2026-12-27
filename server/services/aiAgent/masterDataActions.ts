/**
 * Everyday changes to categories, items, suppliers and customers. They run
 * straight away because they move no money or stock and can be changed back;
 * large batches and removals still wait for the user's approval.
 */
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { formatServerMessage } from "@shared/i18n/serverMessages";
import { stockCategories, stockItems } from "@shared/schema";
import { db } from "../../db";
import { companyItems, defineAction, positiveId as id, type AgentAction } from "./actionParts";
import { AgentActionError, type ActionContext, type PreparedAction } from "./agentTypes";

/** More items than this in one change wait for approval. */
export const MAX_ITEMS_WITHOUT_APPROVAL = 50;

const name = z.string().trim().min(1).max(200);
const contact = z.string().trim().max(300).optional();

const change = (request: PreparedAction["request"]): PreparedAction => ({ request });

/** The category's name from the company's own records, for what the approval says. */
async function categoryName(companyId: number, categoryId: number): Promise<string> {
  const [category] = await db
    .select({ name: stockCategories.name })
    .from(stockCategories)
    .where(and(eq(stockCategories.companyId, companyId), eq(stockCategories.id, categoryId)));
  if (!category) throw new AgentActionError("Category not found. List the categories first.");
  return category.name;
}

const itemsCategorySchema = z.strictObject({ itemIds: z.array(id).min(1).max(1000), categoryId: id.nullable() });

async function prepareItemsCategory(
  { itemIds, categoryId }: z.infer<typeof itemsCategorySchema>,
  { companyId, language }: ActionContext
): Promise<PreparedAction> {
  const action = change({
    method: "POST",
    path: "/api/stock-items/bulk-assign-category",
    body: { ids: itemIds, categoryId },
  });
  if (itemIds.length <= MAX_ITEMS_WITHOUT_APPROVAL) return action;
  const items = await companyItems(companyId, inArray(stockItems.id, itemIds));
  const count = items.length;
  const label =
    categoryId === null
      ? formatServerMessage("AI_WORKER_CLEAR_CATEGORY", language, { count })
      : formatServerMessage("AI_WORKER_MOVE_ITEMS", language, {
          count,
          category: await categoryName(companyId, categoryId),
        });
  return { ...action, approval: { label, preview: { items: items.map((item) => `${item.code} ${item.name}`) } } };
}

const partyFields = { phone: contact, email: contact, address: contact };

export const MASTER_DATA_ACTIONS: AgentAction[] = [
  defineAction("createStockCategory", "{name} Create an item category", z.strictObject({ name }), (p) =>
    change({ method: "POST", path: "/api/stock-categories", body: { name: p.name } })
  ),
  defineAction(
    "renameStockCategory",
    "{categoryId, name} Rename an item category",
    z.strictObject({ categoryId: id, name }),
    (p) =>
      change({
        method: "PATCH",
        path: `/api/stock-categories/${p.categoryId}`,
        body: { name: p.name },
      })
  ),
  defineAction(
    "removeStockCategory",
    "{categoryId} Switch off an item category (waits for approval)",
    z.strictObject({ categoryId: id }),
    async ({ categoryId }, { companyId, language }) => {
      const category = await categoryName(companyId, categoryId);
      const label = formatServerMessage("AI_WORKER_REMOVE_CATEGORY", language, { category });
      return {
        ...change({ method: "DELETE", path: `/api/stock-categories/${categoryId}` }),
        approval: { label, preview: { category } },
      };
    }
  ),
  defineAction(
    "setItemsCategory",
    `{itemIds: number[], categoryId: number|null} Put items in a category, or null to take them out. Over ${MAX_ITEMS_WITHOUT_APPROVAL} items waits for approval`,
    itemsCategorySchema,
    prepareItemsCategory
  ),
  defineAction(
    "createStockGroup",
    "{code, name} Create a stock group",
    z.strictObject({ code: z.string().trim().min(1).max(50), name }),
    (p) => change({ method: "POST", path: "/api/stock-groups", body: { ...p } })
  ),
  defineAction(
    "createStockItem",
    "{code, name, uom, stockGroupId, categoryId?} Create a stock item with no opening stock",
    z.strictObject({
      code: z.string().trim().min(1).max(50),
      name,
      uom: z.string().trim().min(1).max(20),
      stockGroupId: id,
      categoryId: id.optional(),
    }),
    (p) => change({ method: "POST", path: "/api/stock-items", body: { ...p } })
  ),
  defineAction(
    "updateStockItem",
    "{itemId, name?, uom?, stockGroupId?} Change an item's name, unit or stock group",
    z.strictObject({
      itemId: id,
      name: name.optional(),
      uom: z.string().trim().min(1).max(20).optional(),
      stockGroupId: id.optional(),
    }),
    ({ itemId, ...body }) => change({ method: "PATCH", path: `/api/stock-items/${itemId}`, body })
  ),
  defineAction(
    "createSupplier",
    "{legalName, phone?, email?, address?, paymentTerms?} Create a supplier; search first so it is not created twice",
    z.strictObject({ legalName: name, ...partyFields, paymentTerms: contact }),
    (p) => change({ method: "POST", path: "/api/suppliers", body: { ...p } })
  ),
  defineAction(
    "updateSupplier",
    "{supplierId, legalName?, phone?, email?, address?, paymentTerms?} Change a supplier's details",
    z.strictObject({ supplierId: id, legalName: name.optional(), ...partyFields, paymentTerms: contact }),
    ({ supplierId, ...body }) => change({ method: "PATCH", path: `/api/suppliers/${supplierId}`, body })
  ),
  defineAction(
    "createCustomer",
    "{legalName, phone?, email?, address?} Create a customer; search first so it is not created twice",
    z.strictObject({ legalName: name, ...partyFields }),
    (p) => change({ method: "POST", path: "/api/customers", body: { ...p } })
  ),
  defineAction(
    "updateCustomer",
    "{customerId, legalName?, phone?, email?, address?} Change a customer's details",
    z.strictObject({ customerId: id, legalName: name.optional(), ...partyFields }),
    ({ customerId, ...body }) => change({ method: "PUT", path: `/api/customers/${customerId}`, body })
  ),
];
