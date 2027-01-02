import { it, expect, vi, afterEach } from "vitest";
import { accountRequest, mergeProformas, type SavedProforma } from "@shared/mhdAccount";
import { syncAccount, positionKey } from "@/pages/location-inventory/mhd/mhdAccountSync";
import {
  draftScope,
  commitDraft,
  deleteDraft,
  listDrafts,
  newDraft,
} from "@/pages/location-inventory/mhd/mhdDraftStorage";
import { apiRequest } from "@/lib/queryClient";
vi.mock("@/lib/queryClient", () => ({ apiRequest: vi.fn() }));

const scope = draftScope("owner", 5);
afterEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
});
function server() {
  let drafts: SavedProforma[] = [];
  let position: { x: number; y: number } | null | undefined;
  vi.mocked(apiRequest).mockImplementation(async (_method, _url, body) => {
    const r = accountRequest.parse(body);
    const next = mergeProformas(drafts, r);
    drafts = Array.from(next.values());
    if (r.position && (!r.position.initial || position === undefined)) position = r.position.point;
    return Response.json({
      scope,
      position: position ?? null,
      drafts: drafts.filter((d) => d.revision !== r.known[d.id]),
      removed: Object.keys(r.known).filter((id) => !next.has(id)),
    });
  });
}
function snapshot() {
  const entries = Object.entries(localStorage);
  return () => {
    localStorage.clear();
    for (const [k, v] of entries) localStorage.setItem(k, v);
  };
}
it("imports existing drafts and position, downloads on a clean PC, propagates deletion and reset", async () => {
  server();
  const key = positionKey(scope);
  localStorage.setItem(key, JSON.stringify({ x: 120, y: 90 }));
  await commitDraft(scope, "A", { ...newDraft(), name: "Winter" });
  await syncAccount(scope);
  const first = snapshot();
  localStorage.clear();
  await syncAccount(scope);
  expect(listDrafts(scope)[0].name).toBe("Winter");
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ x: 120, y: 90 });
  await deleteDraft(scope, listDrafts(scope)[0], () => true);
  localStorage.removeItem(key);
  localStorage.setItem(key + ":pending", "reset");
  await syncAccount(scope);
  first();
  await syncAccount(scope);
  expect(listDrafts(scope)).toEqual([]);
  expect(localStorage.getItem(key)).toBeNull();
});
it("preserves both edits after an offline conflict and does not duplicate on retry", async () => {
  server();
  const { saved } = await commitDraft(scope, "A", { ...newDraft(), name: "Winter" });
  await syncAccount(scope);
  const second = snapshot();
  await commitDraft(scope, "A", { ...saved, name: "First" });
  await syncAccount(scope);
  second();
  await commitDraft(scope, "B", { ...saved, name: "Second" });
  const offline = snapshot();
  await syncAccount(scope);
  offline();
  await syncAccount(scope);
  expect(
    listDrafts(scope)
      .map((d) => d.name)
      .sort()
  ).toEqual(["Copy · Second", "First"]);
});
