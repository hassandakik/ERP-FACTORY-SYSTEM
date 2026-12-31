// Extracted from ./buildStockTransferDrafts.ts
import { addDays } from "@shared/factoryIntelligence/calendar";
import { companyBusinessDate } from "../services/accounting/companyBusinessDate";
import { db } from "../db";
import * as schema from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { type AIProvider, callAIWithFallback } from "./aiProviders";
import {
  buildStockTransferSuggestionContext,
  matchLocationByName,
} from "../services/stock-transfer-analysis/stockTransferAnalysis";
import type { StockTransferChatDraft } from "./stockTransferDraftsTypes";

/**
 * The AI-suggested OPTIONAL stock transfer branch of `buildStockTransferDrafts`
 * (data-driven analysis). Returns the draft that branch built, if any.
 */
export async function buildStockTransferDraftsAnalysis(args: {
  userMessage: string;
  companyId: number;
  selectedProvider: AIProvider;
}): Promise<StockTransferChatDraft | undefined> {
  const { userMessage, companyId, selectedProvider } = args;
  let stockTransferDraft: StockTransferChatDraft | undefined = undefined;
  // ── AI-suggested OPTIONAL stock transfer (data-driven analysis) ──
  // The LLM only classifies intent + picks locations/date range/aggressiveness.
  // All quantities/numbers come from buildStockTransferSuggestionContext (real SQL).
  const locRows = await db
    .select({ id: schema.locations.id, name: schema.locations.name, code: schema.locations.code })
    .from(schema.locations)
    .where(and(eq(schema.locations.companyId, companyId), isNull(schema.locations.deletedAt)))
    .limit(50);

  const today = await companyBusinessDate(companyId);
  const analysisPrompt = `You are a stock-transfer analysis request parser.
User message: "${userMessage}"
Today: ${today}
Locations (id:name:code): ${locRows.map((l) => `${l.id}:${l.name}:${l.code}`).join(" | ")}

RULES:
1. Extract the source location name and destination location name exactly as the user referred to them (fuzzy match to the list above by NAME, do not invent an id yourself).
2. Extract a lookback window in days if mentioned ("last 7 days" -> 7, "last 30 days" -> 30, "this month" -> use days from the 1st of this month to today). Default to 30 if not mentioned.
3. Extract aggressiveness if mentioned: "aggressive"/"fast"/"more" -> "aggressive", "conservative"/"safe"/"careful" -> "conservative", otherwise "normal".
4. If the user did not name two distinct locations, respond with exactly: null

Respond with ONLY valid JSON (no markdown):
{"sourceLocationName":"...","destinationLocationName":"...","days":NUMBER,"aggressiveness":"conservative"|"normal"|"aggressive"}

If this is not a two-location stock-transfer analysis request, respond with exactly: null`;

  const analysisResult = await callAIWithFallback(
    selectedProvider,
    analysisPrompt,
    [],
    "Extract stock transfer analysis parameters or return null"
  );
  const rawAnalysis = analysisResult.response
    .trim()
    .replace(/```json\n?|```/g, "")
    .trim();

  if (rawAnalysis !== "null" && rawAnalysis.startsWith("{")) {
    const parsedAnalysis = JSON.parse(rawAnalysis);
    const sourceMatch = await matchLocationByName(companyId, parsedAnalysis.sourceLocationName || "");
    const destMatch = await matchLocationByName(companyId, parsedAnalysis.destinationLocationName || "");
    if (sourceMatch.candidates.length > 1 || destMatch.candidates.length > 1) {
      // Ambiguous location name(s) — never guess silently.
      const ambiguous = sourceMatch.candidates.length > 1 ? sourceMatch.candidates : destMatch.candidates;
      const resolveTodaySourceLocationId = () => ({
        date: today,
        sourceLocationId: sourceMatch.matched?.id || 0,
        sourceLocationName: sourceMatch.matched?.name || parsedAnalysis.sourceLocationName || "",
        destinationLocationId: destMatch.matched?.id || 0,
        destinationLocationName: destMatch.matched?.name || parsedAnalysis.destinationLocationName || "",
        items: [],
        locationCandidates: ambiguous.map((c) => ({ id: c.id, name: `${c.name} (${c.code})` })),
        optional: true,
        analysisSummary: "Multiple locations matched that name. Please pick the correct one before I can analyze.",
      });
      stockTransferDraft = resolveTodaySourceLocationId();
    } else if (sourceMatch.matched && destMatch.matched) {
      const days = Math.min(365, Math.max(1, Number(parsedAnalysis.days) || 30));
      const dateTo = today;
      const dateFrom = addDays(today, 1 - days);
      const resolveAggressiveness = () =>
        ["conservative", "normal", "aggressive"].includes(parsedAnalysis.aggressiveness)
          ? parsedAnalysis.aggressiveness
          : "normal";
      const aggressiveness: "conservative" | "normal" | "aggressive" = resolveAggressiveness();
      const ctx = await buildStockTransferSuggestionContext(
        companyId,
        sourceMatch.matched.id,
        destMatch.matched.id,
        dateFrom,
        dateTo,
        { aggressiveness }
      );

      stockTransferDraft = {
        date: today,
        sourceLocationId: ctx.sourceLocationId,
        sourceLocationName: ctx.sourceLocationName,
        destinationLocationId: ctx.destinationLocationId,
        destinationLocationName: ctx.destinationLocationName,
        notes: `AI-suggested optional transfer based on sales/stock analysis (${ctx.dateFrom} to ${ctx.dateTo}).`,
        optional: true,
        analysisSummary: ctx.analysisSummary,
        analysisDateRange: { from: ctx.dateFrom, to: ctx.dateTo },
        aggressiveness: ctx.aggressiveness,
        comparedLocations: `${ctx.sourceLocationName} → ${ctx.destinationLocationName}`,
        oldTransferSummary: ctx.oldTransferSummary,
        items: ctx.items.map((i) => ({
          stockItemId: i.stockItemId,
          stockItemName: i.stockItemName,
          stockItemCode: i.stockItemCode,
          quantity: i.suggestedQty,
          currentStock: i.sourceQty,
          sourceQty: i.sourceQty,
          destinationQty: i.destinationQty,
          sourceSalesQty: i.sourceSalesQty,
          destinationSalesQty: i.destinationSalesQty,
          sourceSalesRate: i.sourceSalesRate,
          destinationSalesRate: i.destinationSalesRate,
          otwQty: i.otwQty,
          otwDetails: i.otwDetails,
          otwSummary: i.otwSummary,
          suggestedQty: i.suggestedQty,
          reason: i.reason,
          confidence: i.confidence,
          oldTransferSummary: i.oldTransferSummary,
          previousTransferQty: i.previousTransferQty,
          previousTransferCount: i.previousTransferCount,
          lastTransferDate: i.lastTransferDate || undefined,
        })),
      };
    }
  }

  return stockTransferDraft;
}
