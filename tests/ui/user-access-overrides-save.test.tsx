/**
 * Individual user overrides, exercised through the save hook: only the cells
 * that differ from the saved overrides are sent (a cleared cell as "inherit"),
 * through the versioned shadow-override endpoint with the member, revision and
 * reason, never through the company-role endpoint; administrators, a role or
 * company mismatch and an active policy lock the editor.
 */
import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  apiRequest: vi.fn(async () => ({ json: async () => ({ revision: 8, applied: 2 }) })),
}));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: mocks.apiRequest,
}));

import { useUserAccessOverridesSave } from "@/pages/settings/useUserAccessOverridesSave";
import { ruleKey } from "@/pages/settings/rolePermissionMatrixModel";

beforeEach(() => mocks.apiRequest.mockClear());

type Options = { role?: string; memberRole?: string; mode?: string; userCompany?: number };

function render(options: Options = {}) {
  const client = new QueryClient();
  const saved = new Map([
    [ruleKey("erp.suppliers", "view"), "allow" as const],
    [ruleKey("erp.customers", "view"), "deny" as const],
  ]);
  const draft = new Map([
    [ruleKey("erp.suppliers", "view"), "allow" as const],
    [ruleKey("erp.customers", "view"), "inherit" as const],
    [ruleKey("erp.vouchers", "edit"), "deny" as const],
  ]);
  const setMessage = vi.fn();
  const { result } = renderHook(
    () =>
      useUserAccessOverridesSave({
        members: {
          data: { companyId: 4, users: [{ userId: "u2", role: options.memberRole ?? "Normal User" }] },
        } as never,
        userId: "u2",
        companyId: 4,
        draft: draft as never,
        module: "all",
        filter: "",
        reason: "Temporary supplier restriction",
        setConfirm: vi.fn(),
        setMessage,
        client,
        user: {
          data: {
            companyId: options.userCompany ?? 4,
            role: options.role ?? "Normal User",
            policy: { mode: options.mode ?? "shadow", revision: 7 },
            enforced: false,
          },
        } as never,
        saved: saved as never,
      }),
    { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }
  );
  return { result, setMessage };
}

describe("saving individual user overrides", () => {
  it("sends only the changed cells, with the revision and reason, to the shadow override endpoint", async () => {
    const { result, setMessage } = render();
    expect(result.current.locked).toBe(false);
    expect(result.current.canSave).toBe(true);
    expect(result.current.changes).toHaveLength(2);
    expect(result.current.changes).toEqual(
      expect.arrayContaining([
        { resource: "erp.vouchers", action: "edit", decision: "deny" },
        { resource: "erp.customers", action: "view", decision: "inherit" },
      ])
    );
    act(() =>
      result.current.batch.mutate({
        changes: result.current.changes,
        reason: "Temporary supplier restriction",
        expectedRevision: 7,
      })
    );
    await waitFor(() => expect(setMessage).toHaveBeenCalled());
    expect(mocks.apiRequest.mock.calls).toEqual([
      [
        "PUT",
        "/api/permissions-v2/user-overrides",
        {
          userId: "u2",
          changes: result.current.changes,
          reason: "Temporary supplier restriction",
          expectedRevision: 7,
        },
      ],
    ]);
    expect(setMessage.mock.calls[0][0]).toMatch(/No live permissions were changed/);
  });

  it("locks the editor for administrators, mismatched roles or companies, and a non-shadow policy", () => {
    expect(render({ memberRole: "Admin", role: "Admin" }).result.current.locked).toBe(true);
    expect(render({ role: "Manager" }).result.current.locked).toBe(true);
    expect(render({ userCompany: 5 }).result.current.locked).toBe(true);
    expect(render({ mode: "active" }).result.current.locked).toBe(true);
    expect(render({ mode: "active" }).result.current.canSave).toBe(false);
  });
});
