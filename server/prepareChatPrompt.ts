// Extracted from ./runChatWithProviders.ts
import { logger } from "./lib/logger";
import { getCachedERPContext, type UserPreferences } from "./chat/erpContext";
import {
  buildSystemPrompt,
  generateQuickSuggestions,
  buildGeneralSystemPrompt,
  buildActionSystemPrompt,
  loadToolData,
  buildToolSystemPrompt,
  TOOL_INTENTS,
} from "./chat/prompts";
import { buildCodeReadPrompt, buildCodeEditPrompt } from "./chat/codeAgentContext";
import { type ChatAccess } from "./chat/chatAccess";
import { redactCostFields } from "./chat/chatRedaction";
import { buildRestrictedSystemPrompt } from "./chat/promptsBuildRestrictedSystemPrompt";
import type { runChatWithProviders } from "./runChatWithProviders";
function withCurrentPageContext(
  systemPrompt: string,
  pageContext: Parameters<typeof runChatWithProviders>[0]["pageContext"]
) {
  // Inject page context into full-context prompt
  if (pageContext?.currentRoute) {
    const pageLines: string[] = [`\n## CURRENT PAGE CONTEXT:`];
    pageLines.push(`- User is currently on route: ${pageContext.currentRoute}`);
    if (pageContext.entityType) pageLines.push(`- Viewing entity type: ${pageContext.entityType}`);
    if (pageContext.entityName) pageLines.push(`- Entity name: ${pageContext.entityName}`);
    if (pageContext.entityId) pageLines.push(`- Entity ID: ${pageContext.entityId}`);
    pageLines.push(
      `Use this context to give more relevant and specific answers (e.g. if they are on the vouchers page, answers about vouchers should be especially specific).`
    );
    systemPrompt = systemPrompt + pageLines.join("\n");
  }
  return systemPrompt;
}

async function loadToolPrompt(
  intent: Parameters<typeof loadToolData>[0],
  companyId: number,
  userMessage: string,
  pageContext: Parameters<typeof runChatWithProviders>[0]["pageContext"],
  access: ChatAccess
) {
  // Tool intents: targeted DB queries, no full ERP context
  const toolStart = Date.now();
  const toolData = await loadToolData(intent, companyId, userMessage);
  logger.info(`[ChatService] Tool data loaded in ${Date.now() - toolStart}ms for intent "${intent}"`);
  return access.showCosts
    ? buildToolSystemPrompt(intent, toolData, pageContext)
    : buildToolSystemPrompt(intent, redactCostFields(toolData), pageContext, false);
}
function promptForAccess(
  context: Awaited<ReturnType<typeof getCachedERPContext>>,
  userPreferences: UserPreferences | undefined,
  access: ChatAccess
) {
  return access.showCosts ? buildSystemPrompt(context, userPreferences) : buildRestrictedSystemPrompt(context);
}

export async function prepareChatPrompt(input: {
  intent: Parameters<typeof loadToolData>[0];
  isActionIntent: boolean;
  companyId: number;
  userMessage: string;
  pageContext: Parameters<typeof runChatWithProviders>[0]["pageContext"];
  sessionReadFiles: string[] | undefined;
  access: ChatAccess;
  userPreferences: UserPreferences | undefined;
}) {
  const { intent, isActionIntent, companyId, userMessage, pageContext, sessionReadFiles, access, userPreferences } =
    input;
  // ── Step 2: Load ERP context only when needed ─────────────────────────
  let systemPrompt: string;
  let suggestions: string[];

  // Variables populated inside code_read / code_edit branches; used later in
  // the parsing block and return value.
  const codeReadFiles: string[] = []; // files read this request (all code intents)
  const codeEditOriginalMap: Record<string, string> = {}; // file → full original content

  if (intent === "general_knowledge") {
    // General knowledge: skip ERP context entirely, use open-ended ChatGPT-style prompt
    systemPrompt = buildGeneralSystemPrompt();
    suggestions = [
      "Write me a simple HTML calculator app",
      "Explain how machine learning works",
      "What's the latest in AI?",
      "Write a Python script to sort a list",
      "Help me write a professional email",
      "What are the pros and cons of React vs Vue?",
    ];
    logger.info("[ChatService] general_knowledge intent — skipping ERP context");
    return { systemPrompt, suggestions, codeReadFiles, codeEditOriginalMap };
  }
  if (intent === "code_read") {
    const codeRead = await buildCodeReadPrompt(userMessage, codeReadFiles);
    return {
      systemPrompt: codeRead.systemPrompt,
      suggestions: codeRead.suggestions,
      codeReadFiles,
      codeEditOriginalMap,
    };
  }
  if (intent === "code_edit") {
    const codeEdit = await buildCodeEditPrompt(userMessage, sessionReadFiles, codeReadFiles, codeEditOriginalMap);
    return {
      systemPrompt: codeEdit.systemPrompt,
      suggestions: codeEdit.suggestions,
      codeReadFiles,
      codeEditOriginalMap,
    };
  }
  if (isActionIntent) {
    // Action intents: skip the expensive full-context load, use a light prompt
    systemPrompt = buildActionSystemPrompt(intent, pageContext);
    suggestions = [];
    logger.info("[ChatService] Skipping getERPContext for action intent");
    return { systemPrompt, suggestions, codeReadFiles, codeEditOriginalMap };
  }
  if (TOOL_INTENTS.has(intent)) {
    systemPrompt = await loadToolPrompt(intent, companyId, userMessage, pageContext, access);
    suggestions = [];
  } else {
    // General / unclassified: load full cached ERP context
    const ctxStart = Date.now();
    const context = await getCachedERPContext(companyId);
    logger.info(`[ChatService] Context ready in ${Date.now() - ctxStart}ms (company ${companyId})`);
    systemPrompt = promptForAccess(context, userPreferences, access);
    suggestions = generateQuickSuggestions(context);

    systemPrompt = withCurrentPageContext(systemPrompt, pageContext);
  }
  return { systemPrompt, suggestions, codeReadFiles, codeEditOriginalMap };
}
