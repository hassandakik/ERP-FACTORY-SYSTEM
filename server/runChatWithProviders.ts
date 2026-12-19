import { prepareChatPrompt } from "./prepareChatPrompt";
import { chatProviderFailure } from "./chatProviderFailure";
// Extracted from ./chatService.ts
import { logger } from "./lib/logger";
import { getSelectedAIProvider, callAIWithFallback } from "./chat/aiProviders";
import { type UserPreferences } from "./chat/erpContext";
import { buildVoucherAndStockDrafts } from "./chat/voucherAndStockDrafts";
import { buildLookupDrafts } from "./chat/lookupDrafts";
import { buildStockTransferDrafts } from "./chat/stockTransferDrafts";
import { detectSmartProvider } from "./chat/intent";
import { tryBuildEarlyMultiSourceTargetTransfer } from "./chat/earlyMultiSourceTransfer";
import { classifyChatIntent, ACTION_INTENTS } from "./chat/prompts";
import { parseCodeEditResponse, type FilePatchDraft } from "./chat/codeAgentContext";
import { buildVerifyContainerDraft } from "./chat/verifyContainerDraft";
import { runPhase1DataQuery } from "./chat/dataQuery";
import type { AIProvider } from "./chat/aiProviders";
import { isCodeAgentEnabled } from "./security/codeAgentPolicy";
import { applyChatAccessToResult, effectiveChatIntent, type ChatAccess } from "./chat/chatAccess";

export async function runChatWithProviders({
  userMessage,
  pageContext,
  sessionReadFiles,
  companyId,
  userPreferences,
  available,
  conversationHistory,
  access,
}: ChatProviderRequest): Promise<{
  response: string;
  suggestions: string[];
  provider?: string;
  voucherDraft?: unknown;
  stockAdjustmentDraft?: unknown;
  stockTransferDraft?: unknown;
  stockTransferDrafts?: unknown[];
  voucherSearchResults?: unknown[];
  stockItemDraft?: unknown;
  priceUpdateDraft?: unknown;
  accountQueryResult?: unknown;
  verifyContainerDraft?: unknown;
  dataQueryResult?: unknown;
  filePatchDrafts?: FilePatchDraft[];
  readFiles?: string[];
}> {
  try {
    const chatStart = Date.now();

    // ── Step 1: Classify intent (pure regex, no AI call) ─────────────────
    const classifiedIntent = classifyChatIntent(userMessage, pageContext);
    // Without ERP data access (POS), or for code questions without the code agent and the
    // Developer role, the answer is general: no company data or source is read or sent.
    const intent = effectiveChatIntent(classifiedIntent, access, isCodeAgentEnabled());
    const isActionIntent = ACTION_INTENTS.has(intent);
    logger.info(`[ChatService] Intent: ${intent} (action=${isActionIntent})`);

    const { systemPrompt, suggestions, codeReadFiles, codeEditOriginalMap } = await prepareChatPrompt({
      intent,
      isActionIntent,
      companyId,
      userMessage,
      pageContext,
      sessionReadFiles,
      access,
      userPreferences,
    });

    // Get selected provider; smart-route if the question type has a best-fit AI
    const adminProvider = await getSelectedAIProvider();
    const smartOverride = detectSmartProvider(userMessage, available);
    const selectedProvider = smartOverride ?? adminProvider;
    logger.info(
      `[ChatService] Provider: ${selectedProvider} (smart=${smartOverride ?? "none"}, admin=${adminProvider}), Available: ${available.join(", ")}`
    );

    // ── Early hard-return: deterministic multi-source, target-quantity stock
    // transfer route. Must run BEFORE the generic AI call (and therefore
    // before voucher extraction, account query, and Phase1 data query, which
    // all run after it in the normal flow) — otherwise generic AI text or a
    // stray extraction pass can hijack a fully deterministic stock-transfer
    // request. Returns null (falls through to normal flow) when the message
    // isn't this kind of request, or when it is but the deterministic parser
    // can't confidently resolve it (legacy LLM-assisted extraction handles
    // that case further down).
    const earlyMultiSourceTransfer = access.erpData
      ? await tryBuildEarlyMultiSourceTargetTransfer(companyId, userMessage, suggestions, selectedProvider)
      : null;
    if (earlyMultiSourceTransfer) {
      logger.info(
        `[ChatService] Early deterministic multi-source stock-transfer route handled request; hard-returning.`
      );
      return earlyMultiSourceTransfer;
    }

    const aiStart = Date.now();
    const { response, usedProvider } = await callAIWithFallback(
      selectedProvider,
      systemPrompt,
      conversationHistory,
      userMessage
    );
    logger.info(`[ChatService] AI call (${usedProvider}) took ${Date.now() - aiStart}ms`);
    // No ERP data tools (drafts, lookups, reports) run for a user without ERP data access.
    if (!access.erpData) return { response, suggestions, provider: usedProvider };

    // ── Code Edit: parse filePatchDrafts (single or multi-file) from AI JSON ──
    let filePatchDrafts: FilePatchDraft[] | undefined = undefined;
    let finalResponse = response;

    if (intent === "code_edit") {
      const codeEditResponse = parseCodeEditResponse(response, codeEditOriginalMap);
      filePatchDrafts = codeEditResponse.filePatchDrafts;
      finalResponse = codeEditResponse.finalResponse;
    }

    const { voucherDraft, stockAdjustmentDraft } = await buildVoucherAndStockDrafts({
      userMessage,
      companyId,
      selectedProvider,
      intent,
    });

    const { voucherSearchResults, stockItemDraft, priceUpdateDraft, accountQueryResult } = await buildLookupDrafts({
      userMessage,
      companyId,
      selectedProvider,
    });

    const { stockTransferDraft, stockTransferDrafts, stockTransferResponseOverride } = await buildStockTransferDrafts({
      userMessage,
      companyId,
      selectedProvider,
      voucherDraft,
      stockAdjustmentDraft,
    });
    if (stockTransferResponseOverride) finalResponse = stockTransferResponseOverride;

    // ── Verify Container Excel detection ──────────────────────────────
    const verifyContainerDraft = await buildVerifyContainerDraft(userMessage, companyId);

    // ── Phase 1: Data Query Handler ───────────────────────────────────────
    // Handles read-only ERP data queries: P&L, cash position, statements, etc.
    // Skipped when a higher-priority draft already handled the message.
    const dataQueryResult = await runPhase1DataQuery({
      userMessage,
      companyId,
      selectedProvider,
      skip: !!(
        voucherDraft ||
        stockAdjustmentDraft ||
        stockTransferDraft ||
        stockTransferDrafts ||
        stockTransferResponseOverride
      ),
    });
    logger.info(`[ChatService] Total chat time: ${Date.now() - chatStart}ms`);
    const buildApplyChatAccessToResultInput = () => ({
      response: finalResponse,
      suggestions,
      provider: usedProvider,
      voucherDraft,
      stockAdjustmentDraft,
      stockTransferDraft,
      stockTransferDrafts: stockTransferDrafts && stockTransferDrafts.length > 0 ? stockTransferDrafts : undefined,
      voucherSearchResults,
      stockItemDraft,
      priceUpdateDraft,
      accountQueryResult,
      verifyContainerDraft,
      dataQueryResult,
      filePatchDrafts: filePatchDrafts && filePatchDrafts.length > 0 ? filePatchDrafts : undefined,
      readFiles: codeReadFiles.length > 0 ? codeReadFiles : undefined,
    });
    return applyChatAccessToResult(
      buildApplyChatAccessToResultInput(),
      access
    );
  } catch (error: unknown) {
    return chatProviderFailure(error);
  }
}

type ChatProviderRequest = {
  userMessage: string;
  pageContext: { currentRoute?: string; entityType?: string; entityId?: number; entityName?: string } | undefined;
  sessionReadFiles: string[] | undefined;
  companyId: number;
  userPreferences: UserPreferences | undefined;
  available: AIProvider[];
  conversationHistory: { role: string; content: string }[];
  access: ChatAccess;
};
