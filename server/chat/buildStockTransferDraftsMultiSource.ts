// Extracted from ./buildStockTransferDrafts.ts
import { companyBusinessDate } from "../services/accounting/companyBusinessDate";
import { db } from "../db";
import * as schema from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { type AIProvider, callAIWithFallback } from "./aiProviders";
import { deterministicParseMultiSourceTransfer, RE_STOCK_GROUP_FILTER_HINT } from "./intent";
import {
  buildStockTransferByTargetQuantityContext,
  matchLocationByName,
} from "../services/stock-transfer-analysis/stockTransferAnalysis";
import { multiSourceDraftsPayload, resolveMultiSourceLocations } from "./multiSourceTargetTransfer";
import type { StockTransferChatDraft } from "./stockTransferDraftsTypes";

/**
 * The multi-source, target-quantity branch of `buildStockTransferDrafts`.
 * Returns whatever that branch assigned: a single draft, several drafts and/or
 * the verbatim response override (each `undefined` when not assigned).
 */
export async function buildStockTransferDraftsMultiSource(args: {
  userMessage: string;
  companyId: number;
  selectedProvider: AIProvider;
}): Promise<{
  stockTransferDraft: StockTransferChatDraft | undefined;
  stockTransferDrafts: StockTransferChatDraft[] | undefined;
  stockTransferResponseOverride: string | undefined;
}> {
  const { userMessage, companyId, selectedProvider } = args;
  let stockTransferDraft: StockTransferChatDraft | undefined = undefined;
  let stockTransferDrafts: StockTransferChatDraft[] | undefined = undefined;
  // Every path below assigns the override, so it needs no initial value here.
  let stockTransferResponseOverride: string | undefined;
  // ── Multi-source, target-quantity transfer (e.g. "410 bales to Kolwezi
  // from Hadi 1,2,3,4, only stock groups Kolwezi already has") ──
  // The LLM only extracts location names/quantity/flags as TEXT; every
  // item/quantity in the resulting draft(s) comes from
  // buildStockTransferByTargetQuantityContext (real SQL) — never invented.
  const locRows = await db
    .select({ id: schema.locations.id, name: schema.locations.name, code: schema.locations.code })
    .from(schema.locations)
    .where(and(eq(schema.locations.companyId, companyId), isNull(schema.locations.deletedAt)))
    .limit(80);

  const today = await companyBusinessDate(companyId);

  // ── Deterministic pass first — grounded in the real location list. ──
  const deterministic = deterministicParseMultiSourceTransfer(userMessage, locRows);

  let destinationName: string | undefined;
  let sourceNames: string[] = [];
  let targetQty: number | undefined;
  let optional = false;
  let onlyDestinationStockGroups = true;
  let dateStr = today;
  const parseTransferParameters = async () => {
    let haveParsedParams = false;

    if (deterministic) {
      destinationName = deterministic.destinationName;
      sourceNames = deterministic.sourceNames;
      targetQty = deterministic.targetQty;
      optional = deterministic.optional;
      onlyDestinationStockGroups = RE_STOCK_GROUP_FILTER_HINT.test(userMessage) || onlyDestinationStockGroups;
      haveParsedParams = true;
    } else {
      const multiPrompt = `You are a stock-transfer request parser for a request that targets a TOTAL QUANTITY across possibly MULTIPLE source locations (not a fixed item list).
User message: "${userMessage}"
Today: ${today}
Locations (id:name:code): ${locRows.map((l) => `${l.id}:${l.name}:${l.code}`).join(" | ")}

RULES:
1. Extract destinationLocationName exactly as the user referred to it (e.g. "Kolwezi"). Do not guess between similarly-named locations (e.g. "Kolwezi" vs "Kolwezi 2") — just report the name the user typed.
2. Extract ALL source location names, expanding any shorthand into a full array. "Hadi 1,2,3,4" -> ["Hadi 1","Hadi 2","Hadi 3","Hadi 4"]. "Hadi 1-4" -> ["Hadi 1","Hadi 2","Hadi 3","Hadi 4"]. Match against the locations list by NAME text only, do not invent ids.
3. Extract targetQty: a whole number of bales/items/units the user wants transferred in TOTAL. If no number is mentioned, use null.
4. Extract optional: true if the user says "optional", otherwise false.
5. Extract date: default to today (${today}) if not specified.
6. Extract onlyDestinationStockGroups: true if the user says things like "only use the same stock groups it already has" / "don't mix X with Y" / similar filtering language. Default true if unclear.

Respond with ONLY valid JSON (no markdown):
{"destinationLocationName":"...","sourceLocationNames":["..."],"targetQty":NUMBER_OR_NULL,"optional":BOOLEAN,"date":"YYYY-MM-DD","onlyDestinationStockGroups":BOOLEAN}

If this is not this kind of quantity-target multi-source transfer request, respond with exactly: null`;

      const multiResult = await callAIWithFallback(
        selectedProvider,
        multiPrompt,
        [],
        "Extract multi-source target-quantity stock transfer parameters or return null"
      );
      const rawMulti = multiResult.response
        .trim()
        .replace(/```json\n?|```/g, "")
        .trim();

      const parsed = parseTransferRequest(rawMulti, today);
      if (parsed) {
        ({ destinationName, sourceNames, targetQty, optional, onlyDestinationStockGroups, dateStr } = parsed);
        haveParsedParams = true;
      }
    }
    return haveParsedParams;
  };
  const haveParsedParams = await parseTransferParameters();

  if (haveParsedParams) {
    destinationName = destinationName || "";

    // Destination must match STRICTLY — never silently pick "Kolwezi 2" for "Kolwezi".
    const destMatch = await matchLocationByName(companyId, destinationName, { strict: true });

    const resolveTransferQuestions = () => {
      if (!destinationName) {
        stockTransferResponseOverride =
          "I need a destination location to build this transfer — which location should receive the stock?";
        return { value: { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } };
      }
      if (!destMatch.matched && destMatch.candidates.length > 0) {
        stockTransferDraft = {
          date: dateStr,
          sourceLocationId: 0,
          sourceLocationName: sourceNames.join(", "),
          destinationLocationId: 0,
          destinationLocationName: destinationName,
          items: [],
          locationCandidates: destMatch.candidates.map((c) => ({ id: c.id, name: `${c.name} (${c.code})` })),
          optional,
        };
        stockTransferResponseOverride = `"${destinationName}" matches more than one location. Please tell me exactly which one you mean before I build the transfer.`;
        return { value: { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } };
      }
      if (!destMatch.matched) {
        stockTransferResponseOverride = `I couldn't find a location matching "${destinationName}". Please give the exact destination location name.`;
        return { value: { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } };
      }
      if (sourceNames.length === 0) {
        stockTransferResponseOverride = `Which source location(s) should I pull stock from for the transfer to ${destMatch.matched.name}?`;
        return { value: { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } };
      }
      if (!targetQty) {
        stockTransferResponseOverride = `How many bales/items in total would you like transferred to ${destMatch.matched.name}?`;
        return { value: { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } };
      }
      return { destination: destMatch.matched, quantity: targetQty };
    };
    const resolveTransferQuestionsResult = resolveTransferQuestions();
    if ("value" in resolveTransferQuestionsResult && resolveTransferQuestionsResult.value)
      return resolveTransferQuestionsResult.value;
    const { destination, quantity } = resolveTransferQuestionsResult;

    const { matchedSources, unresolvedSources, usableSources, sameAsDestination } = await resolveMultiSourceLocations(
      companyId,
      sourceNames,
      destination.id
    );

    if (matchedSources.length === 0) {
      stockTransferResponseOverride = `I couldn't find any of the source locations you mentioned (${sourceNames.join(", ")}). Please give the exact source location name(s).`;
      return { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride };
    }
    if (usableSources.length === 0) {
      stockTransferResponseOverride = `The source location(s) you gave (${sameAsDestination.map((s) => s.name).join(", ")}) are the same as the destination (${destination.name}) — please give different source location(s) to transfer from.`;
      return { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride };
    }

    const ctx = await buildStockTransferByTargetQuantityContext(
      companyId,
      usableSources.map((s) => s.id),
      destination.id,
      quantity,
      { onlyDestinationStockGroups }
    );

    const missingNote = missingSourcesNote(unresolvedSources);

    if (ctx.noEligibleStock) {
      stockTransferResponseOverride = onlyDestinationStockGroups
        ? `I didn't find any eligible stock at ${usableSources.map((s) => s.name).join(", ")}${missingNote} in stock groups already carried at ${destination.name}, so I did not create a transfer draft.`
        : `I didn't find any stock available at ${usableSources.map((s) => s.name).join(", ")}${missingNote}, so I did not create a transfer draft.`;
      return { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride };
    }

    const draftsPayload = multiSourceDraftsPayload(ctx, {
      dateStr,
      destinationName: destination.name,
      onlyDestinationStockGroups,
      optional,
      targetQty: quantity,
      missingNote,
    });

    if (draftsPayload.length === 1) {
      stockTransferDraft = draftsPayload[0];
    } else {
      stockTransferDrafts = draftsPayload;
    }

    const sourcesLabel = usableSources.map((s) => s.name).join("/");
    const draftWord = draftLabel(draftsPayload.length);
    const describeTransferCoverage = () => {
      stockTransferResponseOverride = ctx.shortfall
        ? `Only ${ctx.achievedQty} eligible bale(s)/item(s) found out of requested ${targetQty}${missingNote}. I prepared ${optional ? "optional " : ""}stock transfer ${draftWord} for ${destination.name} using the available eligible stock from ${sourcesLabel}. Review below.`
        : `I prepared ${optional ? "an optional " : ""}stock transfer ${draftWord} for ${ctx.achievedQty} bale(s)/item(s) from ${sourcesLabel} to ${destination.name}${missingNote}. Review below.`;
    };
    describeTransferCoverage();
  } else {
    stockTransferResponseOverride =
      'I couldn\'t tell which destination, source location(s), and total quantity you want for this transfer. Could you restate it, e.g. "transfer 410 bales to Kolwezi from Hadi 1,2,3,4"?';
  }

  return { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride };
}

function parseTransferRequest(rawMulti: string, today: string) {
  if (rawMulti !== "null" && rawMulti.startsWith("{")) {
    const parsedMulti = JSON.parse(rawMulti);
    const destinationName = parsedMulti.destinationLocationName || "";
    const sourceNames = Array.isArray(parsedMulti.sourceLocationNames)
      ? parsedMulti.sourceLocationNames.filter(
          (n: unknown): n is string => typeof n === "string" && n.trim().length > 0
        )
      : [];
    const targetQty =
      Number.isFinite(Number(parsedMulti.targetQty)) && Number(parsedMulti.targetQty) > 0
        ? Math.floor(Number(parsedMulti.targetQty))
        : undefined;
    const optional = parsedMulti.optional === true;
    const onlyDestinationStockGroups = parsedMulti.onlyDestinationStockGroups !== false;
    const dateStr = parsedMulti.date || today;

    return { destinationName, sourceNames, targetQty, optional, onlyDestinationStockGroups, dateStr };
  }
}
function missingSourcesNote(unresolvedSources: readonly string[]) {
  return unresolvedSources.length > 0 ? ` (couldn't find: ${unresolvedSources.join(", ")})` : "";
}

function draftLabel(count: number) {
  return count > 1 ? "drafts" : "draft";
}
