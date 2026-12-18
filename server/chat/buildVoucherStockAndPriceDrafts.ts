// Extracted from ./lookupDrafts.ts
import { db } from "../db";
import * as schema from "@shared/schema";
import { and, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { callAIWithFallback, type AIProvider } from "./aiProviders";
import { RE_PRICE_UPDATE, RE_STOCK_ITEM_CREATE, RE_VOUCHER_SEARCH } from "./intent";

export async function buildVoucherStockAndPriceDrafts(params: {
  userMessage: string;
  companyId: number;
  selectedProvider: AIProvider;
}) {
  const { userMessage, companyId, selectedProvider } = params;

  const voucherSearchResults = await searchVouchers(userMessage, companyId, selectedProvider);
  const stockItemDraft = await draftStockItem(userMessage, companyId, selectedProvider);
  // ── Price list update ──────────────────────────────────────────────
  let priceUpdateDraft = undefined;

  if (RE_PRICE_UPDATE.test(userMessage)) {
    try {
      const [items, masterRows] = await Promise.all([
        db
          .select({ id: schema.stockItems.id, name: schema.stockItems.name, code: schema.stockItems.code })
          .from(schema.stockItems)
          .where(
            and(
              eq(schema.stockItems.companyId, companyId),
              eq(schema.stockItems.active, true),
              isNull(schema.stockItems.deletedAt)
            )
          )
          .limit(120),
        db
          .select({ masterLocationId: schema.locationPriceGroups.masterLocationId })
          .from(schema.locationPriceGroups)
          .where(eq(schema.locationPriceGroups.companyId, companyId)),
      ]);

      const masterIds = [...new Set(masterRows.map((r) => r.masterLocationId))];
      const masterLocations =
        masterIds.length > 0
          ? await db
              .select({ id: schema.locations.id, name: schema.locations.name })
              .from(schema.locations)
              .where(and(eq(schema.locations.companyId, companyId), inArray(schema.locations.id, masterIds)))
          : await db
              .select({ id: schema.locations.id, name: schema.locations.name })
              .from(schema.locations)
              .where(eq(schema.locations.companyId, companyId))
              .limit(20);

      // Fetch follower counts per master for display
      const followerCounts = new Map<number, number>();
      if (masterIds.length > 0) {
        const fRows = await db
          .select({
            masterLocationId: schema.locationPriceGroups.masterLocationId,
            followerLocationId: schema.locationPriceGroups.followerLocationId,
          })
          .from(schema.locationPriceGroups)
          .where(eq(schema.locationPriceGroups.companyId, companyId));
        for (const r of fRows) {
          const resolveFollowerCountsMasterLocation = () => followerCounts.set(r.masterLocationId, (followerCounts.get(r.masterLocationId) ?? 0) + 1);
          resolveFollowerCountsMasterLocation();
        }
      }
      const pricePrompt = `You are a price update extraction assistant.
User message: "${userMessage}"
Stock items (id:name:code): ${items.map((i) => `${i.id}:${i.name}:${i.code}`).join(" | ")}
Price group / master locations (id:name): ${masterLocations.map((l) => `${l.id}:${l.name}`).join(" | ")}

Extract:
- stockItemId: best matching stock item id (fuzzy match on name or code)
- stockItemName: matching item name
- stockItemCode: matching item code
- locationId: best matching master location id (fuzzy match)
- locationName: matching location name
- newPrice: the new selling price as a number

RULES:
1. Match item name/code and location name FUZZILY.
2. newPrice must be a positive number.
3. If the user says "all locations" or doesn't specify a location, pick locationId: null and locationName: "".
4. Also include candidates arrays for disambiguation:
   - itemCandidates: up to 3 item matches [{"id":N,"name":"...","code":"..."}]
   - locationCandidates: up to 3 location matches [{"id":N,"name":"..."}]

Respond with ONLY valid JSON (no markdown):
{"stockItemId":NUMBER,"stockItemName":"...","stockItemCode":"...","locationId":NUMBER_OR_NULL,"locationName":"...","newPrice":NUMBER,"itemCandidates":[...],"locationCandidates":[...]}

If intent is not a price update, respond with exactly: null`;
      const priceResult = await callAIWithFallback(selectedProvider, pricePrompt, [], "Extract price update details");
      const rawPrice = priceResult.response
        .trim()
        .replace(/```json\n?|```/g, "")
        .trim();
      if (isObjectCandidate(rawPrice)) {
        const parsedPrice = JSON.parse(rawPrice);
        const matchesParsedPriceStockId = () => parsedPrice && parsedPrice.stockItemId && parsedPrice.newPrice > 0;
        if (matchesParsedPriceStockId()) {
          const resolveFollowerCount = () => parsedPrice.locationId ? (followerCounts.get(parsedPrice.locationId) ?? 0) : 0;
          priceUpdateDraft = {
            ...parsedPrice,
            followerCount: resolveFollowerCount(),
            allLocations: masterLocations.map((l) => ({ id: l.id, name: l.name })),
          };
        }
      }
    } catch (_) {
      // Extraction failed silently
    }
  }
  return { userMessage, companyId, selectedProvider, voucherSearchResults, stockItemDraft, priceUpdateDraft };
}
async function searchVouchers(userMessage: string, companyId: number, selectedProvider: AIProvider) {
  // ── Voucher search by description ─────────────────────────────────
  let voucherSearchResults:
    | Pick<
        typeof schema.vouchers.$inferSelect,
        "id" | "voucherNumber" | "voucherType" | "voucherDate" | "description" | "totalAmount" | "optional"
      >[]
    | undefined = undefined;

  if (RE_VOUCHER_SEARCH.test(userMessage)) {
    try {
      const termPrompt = `Extract the description search term the user wants to search for in their voucher records.
User message: "${userMessage}"
Return ONLY the search term as plain text (e.g. "rent", "electricity bill", "client ABC"). If no clear term, return null.`;
      const termResult = await callAIWithFallback(selectedProvider, termPrompt, [], "Extract voucher search term");
      const searchTerm = termResult.response
        .trim()
        .replace(/^["']|["']$/g, "")
        .toLowerCase();
      if (searchTerm && searchTerm !== "null" && searchTerm.length > 0) {
        const results = await db
          .select({
            id: schema.vouchers.id,
            voucherNumber: schema.vouchers.voucherNumber,
            voucherType: schema.vouchers.voucherType,
            voucherDate: schema.vouchers.voucherDate,
            description: schema.vouchers.description,
            totalAmount: schema.vouchers.totalAmount,
            optional: schema.vouchers.optional,
          })
          .from(schema.vouchers)
          .where(
            and(
              eq(schema.vouchers.companyId, companyId),
              isNull(schema.vouchers.deletedAt),
              or(
                ilike(schema.vouchers.description, `%${searchTerm}%`),
                ilike(schema.vouchers.voucherNumber, `%${searchTerm}%`)
              )
            )
          )
          .orderBy(desc(schema.vouchers.voucherDate))
          .limit(10);
        if (results.length > 0) {
          voucherSearchResults = results;
        }
      }
    } catch (_) {
      // Search failed silently
    }
  }
  return voucherSearchResults;
}
async function draftStockItem(userMessage: string, companyId: number, selectedProvider: AIProvider) {
  // ── New stock item creation ────────────────────────────────────────
  let stockItemDraft = undefined;

  if (RE_STOCK_ITEM_CREATE.test(userMessage)) {
    try {
      const groups = await db
        .select({ id: schema.stockGroups.id, name: schema.stockGroups.name })
        .from(schema.stockGroups)
        .where(and(eq(schema.stockGroups.companyId, companyId), eq(schema.stockGroups.active, true)))
        .orderBy(schema.stockGroups.name)
        .limit(60);

      const itemPrompt = `You are a stock item creation assistant.
User message: "${userMessage}"
Available stock groups (id:name): ${groups.map((g) => `${g.id}:${g.name}`).join(" | ")}

Extract the following fields from the user's message:
- name: full item name
- code: item code (short identifier, usually letters/numbers)
- uom: unit of measure (e.g. KG, PCS, MTR, LTR, BOX)
- stockGroupId: best matching group id from the list above (fuzzy match)
- stockGroupName: matching group name

RULES:
1. Match stock group name FUZZILY — abbreviations and partial names are fine.
2. If no group matches, set stockGroupId: null and stockGroupName: "".
3. If code is not mentioned, generate a sensible short code from the name (uppercase, max 8 chars).
4. UOM should be normalized to common abbreviations (KG, PCS, MTR, LTR, BOX, etc.).

Respond with ONLY valid JSON (no markdown):
{"name":"...","code":"...","uom":"...","stockGroupId":NUMBER_OR_NULL,"stockGroupName":"..."}

If the user is not clearly trying to create a stock item, respond with exactly: null`;

      const itemResult = await callAIWithFallback(
        selectedProvider,
        itemPrompt,
        [],
        "Extract stock item creation details"
      );
      const rawItem = itemResult.response
        .trim()
        .replace(/```json\n?|```/g, "")
        .trim();
      if (isObjectCandidate(rawItem)) {
        const parsedItem = JSON.parse(rawItem);
        if (parsedItem && parsedItem.name && parsedItem.code && parsedItem.uom) {
          stockItemDraft = {
            name: parsedItem.name,
            code: parsedItem.code.toUpperCase(),
            uom: parsedItem.uom.toUpperCase(),
            stockGroupId: parsedItem.stockGroupId ?? null,
            stockGroupName: parsedItem.stockGroupName ?? "",
            groupCandidates: groups.slice(0, 20).map((g) => ({ id: g.id, name: g.name })),
          };
        }
      }
    } catch (_) {
      // Extraction failed silently
    }
  }
  return stockItemDraft;
}

function isObjectCandidate(text: string) {
  return text !== "null" && text.startsWith("{");
}
