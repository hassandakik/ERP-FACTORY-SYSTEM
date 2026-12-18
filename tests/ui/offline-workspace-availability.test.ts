import { expect, it } from "vitest";
import { canTrySavedWorkspace } from "@/app/offlineWorkspaceAvailability";

it("offers the saved viewer on a disconnected reload without waiting for a paused auth request", () => {
  expect(canTrySavedWorkspace(undefined, null, false)).toBe(true);
});

it("does not replace a confirmed sign-out or an authenticated workspace", () => {
  expect(canTrySavedWorkspace(null, null, false)).toBe(false);
  expect(canTrySavedWorkspace({ id: "cashier" }, new Error("temporary failure"), false)).toBe(false);
  expect(canTrySavedWorkspace(undefined, null, true)).toBe(false);
  expect(canTrySavedWorkspace(undefined, new Error("temporary failure"), true)).toBe(true);
});
