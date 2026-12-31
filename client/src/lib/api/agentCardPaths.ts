// Request paths of one agent's card in GIT Report → Agent Duty. They double as its query keys.

/** Every agent's note in one company. */
export const agentNotesBulkPath = (companyId: number) => `/api/git/agent-notes-bulk/${companyId}`;

/** Every agent's manual entries in one company. */
export const agentAdjustmentsBulkPath = (companyId: number) => `/api/git/agent-adjustments-bulk/${companyId}`;

export const agentNotePath = (companyId: number, agentName: string) =>
  `/api/git/agent-note/${companyId}/${encodeURIComponent(agentName)}`;

export const agentAdjustmentsPath = (companyId: number, agentName: string) =>
  `/api/git/agent-adjustments/${companyId}/${encodeURIComponent(agentName)}`;
