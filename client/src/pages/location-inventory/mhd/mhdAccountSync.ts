import { PROFORMA_SYNC_PATH } from "@/lib/api/proformaSyncPath";
import { defined } from "@shared/defined";
import { accountRequest, accountResponse, type AccountRequest } from "@shared/mhdAccount";
import { apiRequest } from "@/lib/queryClient";
import { listDrafts } from "./mhdDraftStorage";

export const panelChanged = "mhd-panel-changed";
export const panelLoaded = "mhd-panel-loaded";
export const positionKey = (scope: string) => "mhd-sales-position:" + scope.split(":")[2];
const queued = new Map<string, Promise<void>>();

export function syncAccount(scope: string) {
  const key = positionKey(scope);
  const start = () => exchange(scope);
  const task = (queued.get(key) ?? Promise.resolve()).then(start, start);
  queued.set(key, task);
  const clear = () => {
    if (queued.get(key) === task) queued.delete(key);
  };
  task.then(clear, clear);
  return task;
}

async function exchange(scope: string) {
  const key = positionKey(scope);
  const pending = localStorage.getItem(key + ":pending");
  const position = localStorage.getItem(key);
  const metadata = "sync:" + scope;
  const drafts = listDrafts(scope).filter((d) => !d.recovery && d.revision);
  const request: AccountRequest = { scope, known: {}, changes: [], deletes: {} };
  for (const draft of drafts) {
    const base = localStorage.getItem(metadata + draft.id);
    request.known[draft.id] = draft.revision;
    if (base !== draft.revision) request.changes.push({ base, draft });
  }
  for (const k of Object.keys(localStorage)) {
    if (k.startsWith("delete:" + scope)) {
      const id = k.slice(("delete:" + scope).length);
      if (!request.known[id]) request.deletes[id] = defined(localStorage.getItem(k), "deleted draft");
    }
  }
  if (pending || (position && !localStorage.getItem(key + ":loaded"))) {
    request.position = { initial: !pending, point: position ? JSON.parse(position) : null };
  }
  const response = await apiRequest("POST", PROFORMA_SYNC_PATH, accountRequest.parse(request), false, 20000);
  const result = accountResponse.parse(await response.json());
  if (result.scope !== scope) throw new Error("MHD account changed");
  const apply = () => {
    const remote = new Map(result.drafts.map((d) => [d.id, d]));
    const ids = new Set([...Object.keys(request.known), ...remote.keys(), ...Object.keys(request.deletes)]);
    for (const id of ids) {
      const current = localStorage.getItem(scope + id);
      const revision = current ? JSON.parse(current).revision : undefined;
      const draft = remote.get(id);
      const removed = result.removed.includes(id) || (!draft && !!request.deletes[id]);
      if (revision === request.known[id]) {
        if (draft) localStorage.setItem(scope + id, JSON.stringify(draft));
        else if (removed) localStorage.removeItem(scope + id);
      }
      if (removed) localStorage.removeItem(metadata + id);
      else if (revision === request.known[id] || !draft)
        localStorage.setItem(metadata + id, draft?.revision ?? request.known[id]);
      if (request.deletes[id] === localStorage.getItem("delete:" + scope + id))
        localStorage.removeItem("delete:" + scope + id);
    }
    if (localStorage.getItem(key + ":pending") === pending) {
      if (result.position) localStorage.setItem(key, JSON.stringify(result.position));
      else localStorage.removeItem(key);
      localStorage.setItem(key + ":loaded", "1");
      localStorage.removeItem(key + ":pending");
      window.dispatchEvent(new Event(panelLoaded));
    }
  };
  if (navigator.locks) await navigator.locks.request(scope, apply);
  else apply();
}
