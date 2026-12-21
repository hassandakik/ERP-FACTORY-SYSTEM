import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CustomEmployeeAccessSimulation } from "@/pages/settings/users/CustomEmployeeAccessSimulation";
import { installFakeApi } from "./fakeApi";

afterEach(() => {
  cleanup();
});

const result = {
  userId: "member",
  companyId: 7,
  role: "Normal User",
  typeName: "Stock type",
  decision: "conditional",
  reason: "read_policy_passed",
  method: "GET",
  path: "/api/stock-items",
  ruleIds: ["GET /api/stock-items#1"],
  pendingPolicies: [],
  missingPermissions: [],
  assignedLocationId: 12,
  canDeleteRecords: false,
  daybookEditDays: 0,
  financialFields: [],
};
function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <CustomEmployeeAccessSimulation companyId={7} userId="member" />
    </QueryClientProvider>
  );
}
it("uses the read-only admin API, displays conditional results and hides stale results after path changes", async () => {
  const api = installFakeApi();
  api.get("/api/user-feature-overrides/member", result);
  show();
  expect(api.calls).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Check access" }));
  expect(await screen.findByText("Conditional — not an authorization")).toBeInTheDocument();
  expect(api.calls).toHaveLength(1);
  const { method, url } = api.calls[0];
  expect(method).toBe("GET");
  expect(url).toContain("/api/user-feature-overrides/member?");
  expect(url).toContain("companyId=7");
  expect(screen.getByText("Stock type / Normal User")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "API path" }), { target: { value: "/api/suppliers" } });
  expect(screen.queryByText("Conditional — not an authorization")).not.toBeInTheDocument();
});
it("refuses a response for another company or another employee", async () => {
  const api = installFakeApi();
  api.get("/api/user-feature-overrides/member", { ...result, companyId: 8 });
  show();
  fireEvent.click(screen.getByRole("button", { name: "Check access" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
  expect(screen.queryByText("Stock type / Normal User")).not.toBeInTheDocument();
});
