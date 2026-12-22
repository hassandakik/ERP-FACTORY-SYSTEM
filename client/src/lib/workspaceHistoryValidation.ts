import { isRecord } from "@shared/typeGuards";
import { ERP_BACK_CONTROL_SELECTOR, ERP_HISTORY_STATE_KEY, type ErpHistoryMeta } from "./erp-navigation-history-meta";
const WORKSPACE_MODES: readonly unknown[] = ["erp", "factory", "properties", "retail", "pos"];

function hasValidHeader(workspaceScope: string | undefined, candidate: Record<string, unknown>): boolean {
  return candidate.version === 1 && WORKSPACE_MODES.includes(candidate.mode) && candidate.scope === workspaceScope;
}

function hasValidLocation(candidate: Record<string, unknown>): boolean {
  if (typeof candidate.entryUrl !== "string") return false;
  if (candidate.from !== null && typeof candidate.from !== "string") return false;
  return typeof candidate.scrollTop === "number" && Number.isFinite(candidate.scrollTop);
}

export function readWorkspaceMeta(
  workspaceScope: string | undefined,
  state: unknown = window.history.state
): ErpHistoryMeta | null {
  if (!isRecord(state)) return null;
  const candidate = state[ERP_HISTORY_STATE_KEY];
  if (!isRecord(candidate)) return null;
  return hasValidHeader(workspaceScope, candidate) && hasValidLocation(candidate)
    ? (candidate as ErpHistoryMeta)
    : null;
}
// Carry only the browser stack position across an in-document company
// switch. Never restore another workspace's path, form or scroll snapshot.
export function documentDepth(documentId: string | undefined, state: unknown): number | undefined {
  if (!documentId || !isRecord(state)) return;
  const meta = state[ERP_HISTORY_STATE_KEY];
  if (!isRecord(meta) || meta.documentId !== documentId || typeof meta.depth !== "number") return;
  return Number.isSafeInteger(meta.depth) ? meta.depth : undefined;
}
function unmodifiedClick(event: MouseEvent) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

export function legacyBackControl(event: MouseEvent) {
  if (!unmodifiedClick(event)) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const backControl = target.closest(ERP_BACK_CONTROL_SELECTOR);
  if (!backControl || backControl.matches(":disabled, [aria-disabled=true]")) return;
  return backControl;
}
