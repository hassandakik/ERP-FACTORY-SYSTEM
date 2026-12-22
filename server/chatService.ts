/**
 * Chat service orchestrator.
 *
 * Coordinates the chat pipeline: intent classification → prompt selection →
 * provider selection → AI call → draft enrichment → response assembly.
 * The heavier responsibilities live in focused sibling modules:
 *   - server/chat/aiProviders.ts            provider clients, selection, fallback
 *   - server/chat/prompts.ts                system prompts and intent classification
 *   - server/chat/codeAgentContext.ts       code_read / code_edit prompts + patch parsing
 *   - server/chat/verifyContainerDraft.ts   verify-container draft lookup
 *   - server/chat/dataQuery.ts        AI-classified read-only data queries
 *   - server/chat/poTextExtraction.ts       AI PO text → structured PO extraction
 *
 * Public surface is unchanged for backwards compatibility (persistence and
 * provider helpers are re-exported here as before).
 */
import { getAvailableProviders } from "./chat/aiProviders";
import { type UserPreferences } from "./chat/erpContext";
import { type FilePatchDraft } from "./chat/codeAgentContext";
import { runChatWithProviders } from "./runChatWithProviders";
import { NO_CHAT_DATA_ACCESS, type ChatAccess } from "./chat/chatAccess";

export { getERPContext, clearERPContextCache } from "./chat/erpContext";
export { getConfiguredProviders } from "./chat/aiProviders";
export { extractPOFromText, type ExtractedPurchaseOrder } from "./chat/poTextExtraction";
export {
  saveMessage,
  getConversationHistory,
  getConversationHistoryForAI,
  getAllChatHistory,
  saveFeedback,
} from "./chat/persistence";

export async function chat(
  userMessage: string,
  companyId: number,
  conversationHistory: { role: string; content: string }[] = [],
  userPreferences?: UserPreferences,
  pageContext?: { currentRoute?: string; entityType?: string; entityId?: number; entityName?: string },
  sessionReadFiles?: string[],
  access: ChatAccess = NO_CHAT_DATA_ACCESS
): Promise<{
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
  const available = getAvailableProviders();

  if (available.length === 0) {
    return {
      response:
        "AI chatbot is not configured. Please ask an administrator to add at least one AI API key (GEMINI_API_KEY, OPENAI_API_KEY, or XAI_API_KEY).",
      suggestions: [],
    };
  }

  return await runChatWithProviders({
    userMessage,
    pageContext,
    sessionReadFiles,
    companyId,
    userPreferences,
    available,
    conversationHistory,
    access,
  });
}
