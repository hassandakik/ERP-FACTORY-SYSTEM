import { companyBusinessDate } from "../services/accounting/companyBusinessDate";
import { loadChatDraftStockQuantities } from "./draftBalanceBatchReads";
// Extracted from ./stockTransferDrafts.ts to keep that module under the source-size cap.
import { db } from "../db";
import * as schema from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { type AIProvider, callAIWithFallback } from "./aiProviders";
import {
  RE_MULTI_SOURCE_LOCATIONS,
  RE_STOCK_GROUP_FILTER_HINT,
  RE_STOCK_TRANSFER,
  RE_STOCK_TRANSFER_ANALYSIS,
  RE_STOCK_TRANSFER_ANALYSIS_STRICT,
  RE_TARGET_QTY_HINT,
} from "./intent";
import { buildStockTransferDraftsAnalysis } from "./buildStockTransferDraftsAnalysis";
import { buildStockTransferDraftsMultiSource } from "./buildStockTransferDraftsMultiSource";
import type { StockTransferChatDraft } from "./stockTransferDraftsTypes";

export async function buildStockTransferDrafts(params: {
  userMessage: string;
  companyId: number;
  selectedProvider: AIProvider;
  voucherDraft: unknown;
  stockAdjustmentDraft: unknown;
}) {
  const { userMessage, companyId, selectedProvider, voucherDraft, stockAdjustmentDraft } = params;
  // ── Stock transfer detection ───────────────────────────────────────
  let stockTransferDraft: StockTransferChatDraft | undefined = undefined;
  let stockTransferDrafts: StockTransferChatDraft[] | undefined = undefined;
  // When set, this is used verbatim as the assistant's text response for the
  // stock-transfer flow, bypassing the generic "prepared a draft" acknowledgement
  // prompt — guarantees we never claim a draft exists when it doesn't.
  let stockTransferResponseOverride: string | undefined = undefined;
  // Deterministic multi-source/target-quantity signal: an explicit
  // "Hadi 1, Hadi 2, ..." source list, or an explicit quantity ("410 bales")
  // combined with "same stock group" filtering language. This is specific
  // enough on its own to imply transfer intent even when the message never
  // uses the literal words "stock"/"item"/"inventory" (e.g. "optional
  // transfer draft for 410 bales to Kolwezi from Hadi 1, Hadi 2, ...").
  const isMultiSourceTargetQtyRequest = hasMultiSourceSignal(userMessage);

  if (isTransferRequest(userMessage, isMultiSourceTargetQtyRequest, voucherDraft) && !stockAdjustmentDraft) {
    try {
      // The deterministic multi-source/target-quantity builder takes priority
      // over the looser analysis match — a request can say "optional stock
      // transfer" (matching RE_STOCK_TRANSFER_ANALYSIS) while also giving an
      // explicit quantity and named sources, which must go through the
      // deterministic path, not the AI-suggestion analysis path.
      if (RE_STOCK_TRANSFER_ANALYSIS.test(userMessage) && !isMultiSourceTargetQtyRequest) {
        stockTransferDraft = await buildStockTransferDraftsAnalysis({
          userMessage,
          companyId,
          selectedProvider,
        });
      } else if (isMultiSourceTargetQtyRequest) {
        const multiSource = await buildStockTransferDraftsMultiSource({
          userMessage,
          companyId,
          selectedProvider,
        });
        stockTransferDraft = multiSource.stockTransferDraft;
        stockTransferDrafts = multiSource.stockTransferDrafts;
        stockTransferResponseOverride = multiSource.stockTransferResponseOverride;
      } else {
        const [items, locs] = await Promise.all([
          db
            .select({
              id: schema.stockItems.id,
              name: schema.stockItems.name,
              code: schema.stockItems.code,
            })
            .from(schema.stockItems)
            .where(and(eq(schema.stockItems.companyId, companyId), eq(schema.stockItems.active, true)))
            .limit(120),
          db
            .select({ id: schema.locations.id, name: schema.locations.name })
            .from(schema.locations)
            .where(eq(schema.locations.companyId, companyId))
            .limit(30),
        ]);

        const today = await companyBusinessDate(companyId);
        const transferPrompt = `You are a stock transfer extraction assistant.
User message: "${userMessage}"
Today: ${today}
Stock items (id:name:code): ${items.map((i) => `${i.id}:${i.name}:${i.code}`).join(" | ")}
Locations (id:name): ${locs.map((l) => `${l.id}:${l.name}`).join(" | ")}

RULES:
1. Extract a stock transfer only if the user clearly wants to move/transfer stock between locations.
2. Match item names and location names FUZZILY.
3. Extract one source location, one destination location, and a list of items with quantities.
4. Date defaults to today (${today}) if not specified.
5. Also include candidates arrays for disambiguation.

Respond with ONLY valid JSON (no markdown):
{"date":"YYYY-MM-DD","sourceLocationId":NUMBER,"sourceLocationName":"...","destinationLocationId":NUMBER,"destinationLocationName":"...","notes":"...","items":[{"stockItemId":NUMBER,"stockItemName":"...","quantity":NUMBER,"candidates":[{"id":NUMBER,"name":"...","code":"..."}]}],"locationCandidates":[{"id":NUMBER,"name":"..."}]}

If intent is unclear or this is not a stock transfer request, respond with exactly: null`;

        const tfResult = await callAIWithFallback(
          selectedProvider,
          transferPrompt,
          [],
          "Extract stock transfer or return null"
        );
        const rawTf = tfResult.response
          .trim()
          .replace(/```json\n?|```/g, "")
          .trim();
        const populateTransferStock = async () => {
          if (rawTf !== "null" && rawTf.startsWith("{")) {
            const parsedTf: StockTransferChatDraft = JSON.parse(rawTf);
            if (isParsedTransfer(parsedTf)) {
              // Preserve each item's zero-stock default while removing one read
              // per draft line. All rows are scoped to this company and location.
              const stockByItem = await loadChatDraftStockQuantities(
                companyId,
                parsedTf.sourceLocationId,
                parsedTf.items.map((item) => item.stockItemId)
              );
              appendTransferItems(parsedTf, stockByItem);
              stockTransferDraft = parsedTf;
            }
          }
        };
        await populateTransferStock();
      }
      // ── Anti-hallucination guard: never let the assistant claim a draft
      // was prepared unless one was actually built above. ────────────────
      const applyStockTransferResponseOverride = () => {
        if (!stockTransferResponseOverride) {
          if (isPendingDraft(stockTransferDraft)) {
            stockTransferResponseOverride =
              stockTransferDraft.analysisSummary ||
              "That location name matches more than one location. Please tell me exactly which one you mean.";
          } else if (!stockTransferDraft && (!stockTransferDrafts || stockTransferDrafts.length === 0)) {
            stockTransferResponseOverride =
              "I wasn't able to build a stock transfer draft from that — please tell me the exact source location, destination location, and which item(s)/quantities (or a total target quantity) to move.";
          }
        }
      };
      applyStockTransferResponseOverride();
    } catch {
      // Extraction failed silently
      const matchesStockTransferResponseOverride = () =>
        !stockTransferResponseOverride &&
        !stockTransferDraft &&
        (!stockTransferDrafts || stockTransferDrafts.length === 0);
      if (matchesStockTransferResponseOverride()) {
        stockTransferResponseOverride =
          "I wasn't able to build a stock transfer draft from that — please tell me the exact source location, destination location, and which item(s)/quantities (or a total target quantity) to move.";
      }
    }
  }

  // `stockTransferResponseOverride` is only ever assigned inside the
  // stock-transfer extraction block above, so applying it here is safe
  // regardless of `classifyChatIntent`'s result — this guards against the
  // LLM's free-text response claiming a draft was prepared when the
  // deterministic/backend logic actually found none (or a different
  // outcome), which previously only applied when intent happened to equal
  // "create_stock_transfer".

  return {
    stockTransferDraft,
    stockTransferDrafts,
    stockTransferResponseOverride,
  };
}

function isPendingDraft(
  stockTransferDraft: StockTransferChatDraft | undefined
): stockTransferDraft is StockTransferChatDraft {
  return Boolean(
    stockTransferDraft &&
    Array.isArray(stockTransferDraft.locationCandidates) &&
    stockTransferDraft.locationCandidates.length > 0 &&
    (!stockTransferDraft.items || stockTransferDraft.items.length === 0)
  );
}

function appendTransferItems(parsedTf: TransferWithItems, stockByItem: Map<number, number>) {
  for (const item of parsedTf.items) {
    if (item.stockItemId) {
      item.currentStock = stockByItem.get(Number(item.stockItemId)) ?? 0;
    }
  }
}

function isParsedTransfer(parsedTf: StockTransferChatDraft): parsedTf is TransferWithItems {
  return Boolean(
    parsedTf &&
    parsedTf.sourceLocationId &&
    parsedTf.destinationLocationId &&
    Array.isArray(parsedTf.items) &&
    parsedTf.items.length > 0
  );
}

function isTransferRequest(userMessage: string, isMultiSourceTargetQtyRequest: boolean, voucherDraft: unknown) {
  return (
    (RE_STOCK_TRANSFER.test(userMessage) ||
      RE_STOCK_TRANSFER_ANALYSIS.test(userMessage) ||
      isMultiSourceTargetQtyRequest) &&
    !voucherDraft
  );
}

function hasMultiSourceSignal(userMessage: string) {
  const hasMultiSourceQtySignal =
    RE_MULTI_SOURCE_LOCATIONS.test(userMessage) ||
    (RE_TARGET_QTY_HINT.test(userMessage) && RE_STOCK_GROUP_FILTER_HINT.test(userMessage));
  const isMultiSourceTargetQtyRequest =
    (RE_STOCK_TRANSFER.test(userMessage) || hasMultiSourceQtySignal) &&
    !RE_STOCK_TRANSFER_ANALYSIS_STRICT.test(userMessage) &&
    hasMultiSourceQtySignal;
  return isMultiSourceTargetQtyRequest;
}

type TransferWithItems = StockTransferChatDraft & {
  items: NonNullable<StockTransferChatDraft["items"]>;
};
