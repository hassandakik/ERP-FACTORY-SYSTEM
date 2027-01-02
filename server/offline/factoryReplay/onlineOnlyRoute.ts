/** Full offline mode: a write that stays online-only, and the reasons there are. */
import type { FactoryOfflineMethod } from "./factoryOfflineRoute";

export interface OnlineOnlyRoute {
  method: FactoryOfflineMethod;
  path: string;
  why: string;
}

export const ONLINE_ONLY_REASONS = Object.freeze({
  DEVICES: "Attendance devices report to the cloud directly; their keys and settings are kept there.",
  SECURITY: "Accounts, passwords and permissions: only the cloud decides who may do what.",
  LIVE_APPROVAL: "Needs a manager's live approval from the cloud; never recorded or replayed.",
  LIVE_APPROVAL2: "Approval, numbering or delivery the cloud hands out live between several people.",
  LIVE_PEOPLE: "Between people who are online now (chat, notifications, tickets, screen sharing, message tests).",
  AI: "The assistant runs on an outside service: needs the internet.",
  TRACKING: "Calls an outside tracking service: needs the internet.",
  SYNC: "The offline copy's own exchange with the cloud.",
  SYSTEM: "System support and test tools, run on the cloud.",
  COMPANY: "Creates, resets or removes a whole company: run online only.",
  REPAIR: "Company-wide recalculation, repair or one-off migration: runs online against the full data.",
  INTERCOMPANY: "Changes two companies' books together: run online, where both are complete.",
  REPORT_BUILDER: "The report builder keeps its templates and files in the cloud only.",
  EMAIL_EXPORT: "Sends exports by email from the cloud.",
  SPLIT_VOUCHER: "Monthly split schedules: the cloud posts each month on its date, so plans are kept there only.",
  DRAFT_TRANSFER: "Saves and approves a draft transfer together, against the charges the cloud holds at that moment.",
  PENDING_BALES: "A pending bale's FIN number comes from the cloud, so two PCs never print the same one.",
  DRAFT_SYNC:
    "Keeps one person's proforma drafts in step across computers; a PC keeps its own copy until it is online.",
  REFSAC:
    "Master bale and REF SAC stock: weight is reserved atomically online; offline creation is unsupported (REF SAC docs, phases 2 and 5).",
  WALLET:
    "FX agent wallet funding: the EUR wallet and its USD payment are reconciled online against the approved rate.",
});

export const online = (method: FactoryOfflineMethod, path: string, why: string): OnlineOnlyRoute => ({
  method,
  path,
  why,
});
