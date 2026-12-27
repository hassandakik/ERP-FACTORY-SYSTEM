/** What the AI worker may look up, on top of the read tools in server/aiAgentTools.ts. */
import { and, asc, eq, ilike, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { locations, suppliers, stockCategories, stockGroups, stockItems } from "@shared/schema";
import { NO_AGENT_DATA_ACCESS, TOOL_REGISTRY, runTool, type ToolResult } from "../../aiAgentTools";
import type { ChatAccess } from "../../chat/chatAccess";
import { db } from "../../db";

const PAGE = 100;

const listItemsSchema = z.strictObject({
  search: z.string().max(200).optional(),
  categoryId: z.number().int().positive().optional(),
  withoutCategory: z.boolean().optional(),
  page: z.number().int().min(1).max(1000).optional(),
});

async function listStockItems(companyId: number, params: Record<string, unknown>) {
  const { search, categoryId, withoutCategory, page = 1 } = listItemsSchema.parse(params);
  const rows = await db
    .select({
      id: stockItems.id,
      code: stockItems.code,
      name: stockItems.name,
      uom: stockItems.uom,
      categoryId: stockItems.categoryId,
      stockGroupId: stockItems.stockGroupId,
      sellingPrice: stockItems.sellingPrice,
    })
    .from(stockItems)
    .where(
      and(
        eq(stockItems.companyId, companyId),
        eq(stockItems.active, true),
        isNull(stockItems.deletedAt),
        search ? or(ilike(stockItems.name, `%${search}%`), ilike(stockItems.code, `%${search}%`)) : undefined,
        categoryId ? eq(stockItems.categoryId, categoryId) : undefined,
        withoutCategory ? isNull(stockItems.categoryId) : undefined
      )
    )
    .orderBy(asc(stockItems.id))
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  return { items: rows.slice(0, PAGE), page, morePages: rows.length > PAGE };
}

const listSuppliersSchema = listItemsSchema.pick({ search: true, page: true });

/** This company's suppliers only: the chat's searchSuppliers also finds those of other companies. */
async function listSuppliers(companyId: number, params: Record<string, unknown>) {
  const { search, page = 1 } = listSuppliersSchema.parse(params);
  const rows = await db
    .select({ id: suppliers.id, code: suppliers.code, name: suppliers.legalName, phone: suppliers.phone })
    .from(suppliers)
    .where(
      and(
        eq(suppliers.companyId, companyId),
        eq(suppliers.active, true),
        isNull(suppliers.deletedAt),
        search ? or(ilike(suppliers.legalName, `%${search}%`), ilike(suppliers.code, `%${search}%`)) : undefined
      )
    )
    .orderBy(asc(suppliers.id))
    .limit(PAGE + 1)
    .offset((page - 1) * PAGE);
  return { suppliers: rows.slice(0, PAGE), page, morePages: rows.length > PAGE };
}

/** `forModel` tells the AI model what a look-up takes and gives; users never see it. */
const LISTS = {
  listSuppliers: {
    forModel: `{search?, page?} List the company's suppliers with their ids, ${PAGE} a page`,
    load: listSuppliers,
  },
  listStockItems: {
    forModel: `{search?, categoryId?, withoutCategory?, page?} List items with their ids, codes and category, ${PAGE} a page`,
    load: listStockItems,
  },
  listStockCategories: {
    forModel: "{} List item categories with their ids",
    load: async (companyId: number) => ({
      categories: await db
        .select({ id: stockCategories.id, name: stockCategories.name })
        .from(stockCategories)
        .where(and(eq(stockCategories.companyId, companyId), eq(stockCategories.active, true)))
        .orderBy(asc(stockCategories.id)),
    }),
  },
  listStockGroups: {
    forModel: "{} List stock groups with their ids",
    load: async (companyId: number) => ({
      groups: await db
        .select({ id: stockGroups.id, code: stockGroups.code, name: stockGroups.name })
        .from(stockGroups)
        .where(and(eq(stockGroups.companyId, companyId), eq(stockGroups.active, true), isNull(stockGroups.deletedAt)))
        .orderBy(asc(stockGroups.id)),
    }),
  },
  listLocations: {
    forModel: "{} List locations with their ids",
    load: async (companyId: number) => ({
      locations: await db
        .select({ id: locations.id, code: locations.code, name: locations.name })
        .from(locations)
        .where(eq(locations.companyId, companyId))
        .orderBy(asc(locations.id)),
    }),
  },
};

/** Left out of the chat's tools: drafts that save nothing, file advice, and the supplier search across companies. */
const NOT_FOR_WORKER = new Set([
  "searchSuppliers",
  "compareExcelFiles",
  "prepareVoucherDraft",
  "preparePurchaseOrderDraft",
  "preparePriceUpdateDraft",
  "prepareStockAdjustmentDraft",
]);

const CHAT_READS = TOOL_REGISTRY.filter((tool) => !NOT_FOR_WORKER.has(tool.name));

const isList = (tool: string): tool is keyof typeof LISTS => Object.hasOwn(LISTS, tool);

export const isAgentRead = (tool: string) => isList(tool) || CHAT_READS.some((read) => read.name === tool);

export const AGENT_READ_DESCRIPTIONS = [
  ...Object.entries(LISTS).map(([name, list]) => `${name} ${list.forModel}`),
  ...CHAT_READS.map((tool) => `${tool.name} ${JSON.stringify(tool.paramSchema ?? {})} ${tool.description}`),
];

/** Runs one look-up with the user's own data and cost visibility. */
export async function runAgentRead(
  tool: string,
  params: Record<string, unknown>,
  who: { companyId: number; userId: string; access: ChatAccess }
): Promise<ToolResult> {
  if (!isList(tool)) return runTool(who.companyId, who.userId, tool, params, who.access);
  if (!who.access.erpData) return { ok: false, error: NO_AGENT_DATA_ACCESS };
  return { ok: true, data: await LISTS[tool].load(who.companyId, params) };
}
