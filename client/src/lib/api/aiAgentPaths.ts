/** Where the AI Command Center gives jobs, decides approvals and reads an attached purchase order. */
export const AI_AGENT_PATHS = {
  tasks: "/api/ai-agent/tasks",
  approvals: "/api/ai-agent/approvals",
  parsePurchaseOrder: "/api/chatbot/parse-po-file",
} as const;
